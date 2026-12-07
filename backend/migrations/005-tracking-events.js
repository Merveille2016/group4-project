module.exports = {
  description: 'Tracking event collection for visitor behaviour',

  async up(db) {
    const existing = await db.listCollections({ name: 'trackingevents' }, { nameOnly: true }).toArray();
    if (existing.length === 0) await db.createCollection('trackingevents');
    const events = db.collection('trackingevents');
    await events.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    await events.createIndex({ ts: 1 });
    await events.createIndex({ sessionId: 1, ts: 1 });
    await events.createIndex({ type: 1, ts: 1 });
  },

  async down(db) {
    const existing = await db.listCollections({ name: 'trackingevents' }, { nameOnly: true }).toArray();
    if (existing.length > 0) await db.collection('trackingevents').drop();
  },
};
