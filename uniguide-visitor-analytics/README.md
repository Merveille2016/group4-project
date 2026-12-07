# UniGuide Visitor Analytics

This package adds visitor analytics API endpoints and a React dashboard component.

## Files

- `backend/routes/analytics.js` — Express + MongoDB API for app visits, school page sessions, and admin summaries.
- `frontend/src/components/VisitorAnalytics.jsx` — React dashboard panel.
- `frontend/src/components/visitor-analytics.css` — dashboard styles.

## Backend integration

This route expects an existing MongoDB connection and your existing admin middleware.

In your Express server file, after MongoDB is connected:

```js
const createAnalyticsRouter = require("./routes/analytics");
app.use("/api/analytics", createAnalyticsRouter({ db, requireAdmin }));
```

Ensure your server has JSON parsing enabled before the routes:

```js
app.use(express.json());
```

Do not expose the dashboard endpoint publicly. Pass your real admin-authentication middleware as `requireAdmin`.

## Frontend integration

Import the component and stylesheet into your existing admin dashboard page:

```jsx
import VisitorAnalytics from "./components/VisitorAnalytics";
import "./components/visitor-analytics.css";

// Place inside the admin dashboard layout:
<VisitorAnalytics />
```

Adjust the import paths to match your project's folders. If the API is on another host, set `VITE_API_BASE_URL` in your frontend environment.

## Add tracking events

Create one visitor ID per browser session and send an app visit when the app session begins:

```js
const visitorId =
  sessionStorage.getItem("ug_visitor_id") || crypto.randomUUID();
sessionStorage.setItem("ug_visitor_id", visitorId);

fetch("/api/analytics/app-visit", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ visitorId }),
});
```

When a visitor opens a school details page, send:

```js
const visitId = crypto.randomUUID();

fetch("/api/analytics/school-start", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    visitorId,
    visitId,
    schoolId: school._id,
    schoolName: school.name,
  }),
});
```

When the visitor leaves that school's details page, send:

```js
fetch("/api/analytics/school-end", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  keepalive: true,
  body: JSON.stringify({ visitorId, visitId }),
});
```

Keep `visitorId` and `visitId` available until the school page is closed. In a React page, start the visit on mount and end it in the cleanup function. Also end the previous visit when navigating directly from one school page to another.

## Important notes

- The figures will be zero until tracking events are added and real visits occur.
- Average school viewing time uses completed sessions only.
- The API currently groups peak hours in UTC and labels them as UTC. Convert timestamps consistently if you want Cameroon local time (Africa/Douala).
- This implementation records page visits, not unique human identities. A visitor ID stored in session storage identifies a browser session and can be reset.
- Add rate limiting and your project's normal validation/security controls before production deployment.
