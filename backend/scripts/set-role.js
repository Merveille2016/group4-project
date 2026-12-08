require('dotenv').config();

const mongoose = require('mongoose');
const Admin = require('../models/Admin');

// npm run set-role -- someone@example.com admin
async function main() {
  const [email, role] = process.argv.slice(2);
  if (!email || !['user', 'admin'].includes(role)) {
    throw new Error('Usage: npm run set-role -- <email> <user|admin>');
  }
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set (check backend/.env)');

  await mongoose.connect(process.env.MONGO_URI);
  try {
    const admin = await Admin.findOneAndUpdate({ email: email.trim().toLowerCase() }, { role }, { new: true });
    if (!admin) throw new Error(`No account found for ${email}`);
    console.log(`✅ ${admin.email} is now ${role === 'admin' ? 'an admin' : 'a user'}.`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(`❌ ${error.message}`);
  process.exit(1);
});
