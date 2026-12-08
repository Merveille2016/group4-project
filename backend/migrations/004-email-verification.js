module.exports = {
  description: 'Email verified flag on admins and the email verification token collection',

  // Accounts made before verification existed are trusted, new ones start unverified
  async up(db) {
    await db.collection('admins').updateMany({ emailVerified: { $exists: false } }, { $set: { emailVerified: true } });

    const existing = await db.listCollections({ name: 'emailverificationtokens' }, { nameOnly: true }).toArray();
    if (existing.length === 0) await db.createCollection('emailverificationtokens');
    const tokens = db.collection('emailverificationtokens');
    await tokens.createIndex({ tokenHash: 1 }, { unique: true });
    await tokens.createIndex({ admin: 1 });
    await tokens.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  },

  async down(db) {
    await db.collection('admins').updateMany({}, { $unset: { emailVerified: '' } });
    const existing = await db.listCollections({ name: 'emailverificationtokens' }, { nameOnly: true }).toArray();
    if (existing.length > 0) await db.collection('emailverificationtokens').drop();
  },
};
