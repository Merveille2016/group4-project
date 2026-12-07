module.exports = {
  description: 'Daily visitor summaries that outlive the raw tracking events',

  async up(db) {
    const existing = await db.listCollections({ name: 'dailystats' }, { nameOnly: true }).toArray();
    if (existing.length === 0) await db.createCollection('dailystats');
    await db.collection('dailystats').createIndex({ day: 1 }, { unique: true });
  },

  async down(db) {
    const existing = await db.listCollections({ name: 'dailystats' }, { nameOnly: true }).toArray();
    if (existing.length > 0) await db.collection('dailystats').drop();
  },
};
