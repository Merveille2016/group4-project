const seed = require('../data/universities.seed.json');

// Moves the school list that used to live in the frontend into the database.
// Only seeds an empty collection so it never overwrites edits made from the dashboard.

module.exports = {
  description: 'Universities collection, seeded with the original school list',

  async up(db) {
    const existing = await db.listCollections({ name: 'universities' }, { nameOnly: true }).toArray();
    if (existing.length === 0) await db.createCollection('universities');

    const universities = db.collection('universities');
    await universities.createIndex({ slug: 1 }, { unique: true });

    if (await universities.countDocuments() === 0) {
      // Spread createdAt by a millisecond each so the list keeps its original order
      const start = Date.now();
      await universities.insertMany(seed.map((u, i) => {
        const at = new Date(start + i);
        return {
          altName: null, region: null, location: null, branches: null,
          website: null, websiteNote: null, phone: null,
          ...u,
          createdAt: at,
          updatedAt: at,
        };
      }));
    }
  },

  async down(db) {
    const existing = await db.listCollections({ name: 'universities' }, { nameOnly: true }).toArray();
    if (existing.length > 0) await db.collection('universities').drop();
  },
};
