/**
 * UniGuide Cameroon - Visitor Analytics API
 *
 * Save as: backend/routes/analytics.js
 *
 * Purpose:
 * 1. Count visits to the app.
 * 2. Measure how long visitors view each school.
 * 3. Show the busiest hours of app usage.
 *
 * This project uses Express and MongoDB (as described in the repository README).
 *
 * Mount in your existing backend server after connecting to MongoDB:
 *
 *   const createAnalyticsRouter = require("./routes/analytics");
 *   app.use(
 *     "/api/analytics",
 *     createAnalyticsRouter({ db, requireAdmin })
 *   );
 *
 * `db` must be your connected MongoDB database.
 * `requireAdmin` must be your EXISTING admin-authentication middleware.
 * Do not create a public dashboard endpoint: protect it with requireAdmin.
 *
 * FRONTEND TRACKING EXAMPLE (adapt this to your school details page):
 *
 *   const visitorId =
 *     sessionStorage.getItem("ug_visitor_id") ||
 *     crypto.randomUUID();
 *   sessionStorage.setItem("ug_visitor_id", visitorId);
 *
 *   // When the app opens:
 *   fetch("/api/analytics/app-visit", {
 *     method: "POST",
 *     headers: { "Content-Type": "application/json" },
 *     body: JSON.stringify({ visitorId })
 *   });
 *
 *   // When a school details page opens:
 *   const visitId = crypto.randomUUID();
 *   sessionStorage.setItem("ug_school_visit_id", visitId);
 *   fetch("/api/analytics/school-start", {
 *     method: "POST",
 *     headers: { "Content-Type": "application/json" },
 *     body: JSON.stringify({
 *       visitorId,
 *       visitId,
 *       schoolId: school._id,
 *       schoolName: school.name
 *     })
 *   });
 *
 *   // When leaving/changing the school details page:
 *   const visitId = sessionStorage.getItem("ug_school_visit_id");
 *   fetch("/api/analytics/school-end", {
 *     method: "POST",
 *     headers: { "Content-Type": "application/json" },
 *     keepalive: true,
 *     body: JSON.stringify({ visitorId, visitId })
 *   });
 *
 * The frontend must call school-end when the visitor leaves the school page.
 * A page that never sends school-end cannot contribute a completed duration.
 */

const express = require("express");
const { ObjectId } = require("mongodb");

function createAnalyticsRouter({ db, requireAdmin }) {
  if (!db) {
    throw new Error("Analytics router requires the connected MongoDB db object.");
  }
  if (typeof requireAdmin !== "function") {
    throw new Error("Pass your existing requireAdmin middleware to protect analytics.");
  }

  const router = express.Router();
  const appVisits = db.collection("analytics_app_visits");
  const schoolVisits = db.collection("analytics_school_visits");

  const cleanText = (value, max = 160) =>
    typeof value === "string" ? value.trim().slice(0, max) : "";

  const validId = (value) =>
    typeof value === "string" && value.length >= 8 && value.length <= 100;

  // Record an app visit. The frontend should send one event per app session.
  router.post("/app-visit", async (req, res) => {
    try {
      const visitorId = cleanText(req.body?.visitorId, 100);
      if (!validId(visitorId)) {
        return res.status(400).json({ message: "A valid visitorId is required." });
      }

      await appVisits.insertOne({
        visitorId,
        visitedAt: new Date(),
      });

      return res.status(201).json({ message: "App visit recorded." });
    } catch (error) {
      console.error("Analytics app-visit error:", error);
      return res.status(500).json({ message: "Could not record app visit." });
    }
  });

  // Record the moment a visitor opens a school's details page.
  router.post("/school-start", async (req, res) => {
    try {
      const visitorId = cleanText(req.body?.visitorId, 100);
      const visitId = cleanText(req.body?.visitId, 100);
      const schoolId = cleanText(req.body?.schoolId, 100);
      const schoolName = cleanText(req.body?.schoolName, 160);

      if (!validId(visitorId) || !validId(visitId) || !schoolId || !schoolName) {
        return res.status(400).json({
          message: "visitorId, visitId, schoolId and schoolName are required.",
        });
      }

      await schoolVisits.updateOne(
        { visitId },
        {
          $setOnInsert: {
            visitorId,
            visitId,
            schoolId,
            schoolName,
            startedAt: new Date(),
            endedAt: null,
            durationSeconds: null,
          },
        },
        { upsert: true }
      );

      return res.status(201).json({ message: "School visit started." });
    } catch (error) {
      console.error("Analytics school-start error:", error);
      return res.status(500).json({ message: "Could not start school visit." });
    }
  });

  // Record when the visitor leaves the school's details page.
  router.post("/school-end", async (req, res) => {
    try {
      const visitorId = cleanText(req.body?.visitorId, 100);
      const visitId = cleanText(req.body?.visitId, 100);

      if (!validId(visitorId) || !validId(visitId)) {
        return res.status(400).json({
          message: "A valid visitorId and visitId are required.",
        });
      }

      const visit = await schoolVisits.findOne({ visitId, visitorId });
      if (!visit) {
        return res.status(404).json({ message: "School visit was not found." });
      }

      if (visit.endedAt) {
        return res.json({ message: "School visit was already completed." });
      }

      const endedAt = new Date();
      const durationSeconds = Math.max(
        0,
        Math.round((endedAt.getTime() - visit.startedAt.getTime()) / 1000)
      );

      await schoolVisits.updateOne(
        { visitId, visitorId, endedAt: null },
        { $set: { endedAt, durationSeconds } }
      );

      return res.json({ message: "School visit completed.", durationSeconds });
    } catch (error) {
      console.error("Analytics school-end error:", error);
      return res.status(500).json({ message: "Could not complete school visit." });
    }
  });

  // Admin dashboard analytics. `days` can be 7, 30, or 90.
  router.get("/dashboard", requireAdmin, async (req, res) => {
    try {
      const allowedDays = [7, 30, 90];
      const requestedDays = Number.parseInt(req.query.days, 10) || 30;
      const days = allowedDays.includes(requestedDays) ? requestedDays : 30;
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

      const [totalAppVisits, schoolSummary, hourlyTraffic, totalSchoolViews] =
        await Promise.all([
          appVisits.countDocuments({ visitedAt: { $gte: since } }),

          schoolVisits.aggregate([
            {
              $match: {
                startedAt: { $gte: since },
                endedAt: { $ne: null },
                durationSeconds: { $ne: null },
              },
            },
            {
              $group: {
                _id: { schoolId: "$schoolId", schoolName: "$schoolName" },
                visits: { $sum: 1 },
                averageSeconds: { $avg: "$durationSeconds" },
                totalSeconds: { $sum: "$durationSeconds" },
              },
            },
            {
              $project: {
                _id: 0,
                schoolId: "$_id.schoolId",
                schoolName: "$_id.schoolName",
                visits: 1,
                averageSeconds: { $round: ["$averageSeconds", 1] },
                averageMinutes: {
                  $round: [{ $divide: ["$averageSeconds", 60] }, 2],
                },
                totalSeconds: 1,
              },
            },
            { $sort: { visits: -1 } },
          ]).toArray(),

          appVisits.aggregate([
            { $match: { visitedAt: { $gte: since } } },
            {
              $group: {
                // MongoDB's $hour uses UTC. The dashboard labels this clearly.
                _id: { $hour: "$visitedAt" },
                visits: { $sum: 1 },
              },
            },
            { $sort: { visits: -1 } },
          ]).toArray(),

          schoolVisits.countDocuments({ startedAt: { $gte: since } }),
        ]);

      const busiestHour = hourlyTraffic.length
        ? {
            hourUtc: hourlyTraffic[0]._id,
            labelUtc: `${String(hourlyTraffic[0]._id).padStart(2, "0")}:00–${String(
              (hourlyTraffic[0]._id + 1) % 24
            ).padStart(2, "0")}:00 UTC`,
            visits: hourlyTraffic[0].visits,
          }
        : null;

      return res.json({
        periodDays: days,
        timezone: "UTC",
        totalAppVisits,
        totalSchoolViews,
        busiestHour,
        hourlyTraffic: hourlyTraffic.map((item) => ({
          hourUtc: item._id,
          labelUtc: `${String(item._id).padStart(2, "0")}:00`,
          visits: item.visits,
        })),
        schools: schoolSummary,
        generatedAt: new Date().toISOString(),
      });
    } catch (error) {
      console.error("Analytics dashboard error:", error);
      return res.status(500).json({ message: "Could not load analytics dashboard." });
    }
  });

  return router;
}

module.exports = createAnalyticsRouter;
