const User = require('../models/User');
const EmailUser = require('../models/EmailUser');
const GoogleUser = require('../models/GoogleUser');

// JWTs are issued against different collections depending on the login path
// (emailauth/google/freighter -> users, legacy register -> emailusers,
// google verify -> googleusers). Resolve a token's user id across all of them.
async function findUserById(id) {
  if (!id) return null;
  const user = await User.findById(id);
  if (user) return user;
  const emailUser = await EmailUser.findById(id);
  if (emailUser) return emailUser;
  return GoogleUser.findById(id);
}

module.exports = findUserById;
