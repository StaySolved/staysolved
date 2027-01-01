/**
 * The way back in, for the day the only administrator has left or cannot sign in: gives a
 * person who is already in the app the role that holds every permission. It makes nobody
 * new and changes no password: that person signs in as they always did.
 *
 * With --new-password it also lets that person in when they forgot their password or lost
 * the phone with their two-factor codes. They can be the only person in the app. They get a
 * new password, shown once here and changed at their next sign-in (for someone who signs in
 * with a badge number, a new PIN, which stays until an administrator changes it); wherever
 * they are signed in, they are signed out; a lock from too many wrong tries ends; and their
 * two-factor sign-in is switched off, to be set up again.
 *
 * Run by whoever looks after the server, where the app runs:
 *   node scripts/restoreAdministrator.js person@plant.example
 *   node scripts/restoreAdministrator.js 1042            (a badge number)
 *   node scripts/restoreAdministrator.js person@plant.example --new-password
 * With Docker:
 *   docker compose exec app node scripts/restoreAdministrator.js person@plant.example
 *
 * What it did is written to the audit log.
 */

require('dotenv').config();
const mongoose = require('mongoose');

const run = async () => {
  try {
    const given = process.argv.slice(2);
    const options = given.filter(one => one.startsWith('--'));
    const unknown = options.find(one => one !== '--new-password');
    if (unknown) throw new Error(`There is no option ${unknown}. The one there is: --new-password`);
    await mongoose.connect(process.env.MONGO_URI, process.env.MONGO_DB_NAME ? { dbName: process.env.MONGO_DB_NAME } : {});
    const done = await require('../services/installService')
      .restoreAdministrator(given.find(one => !one.startsWith('--')), { newPassword: options.length > 0 });
    console.log(`${done.name} now has the role "${done.role}" and can do everything in the app.${done.signIn ? '' : ' They sign in as they always did.'}`);
    if (done.signIn) {
      console.log(`\n  They sign in with:  ${done.signIn}\n  ${done.newPin ? 'New PIN:            ' : 'One-time password:  '}${done.newPin || done.newPassword}\n`);
      console.log('It is shown only this once. They are signed out everywhere, and their two-factor sign-in is off.');
      if (done.endedOn) console.log(`Their account had ended (last day ${done.endedOn}). It is open again.`);
      console.log(done.newPin
        ? 'The PIN stays until an administrator, or this command again, gives them another.'
        : 'The app asks them for a password of their own when they sign in.');
    }
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error(error.message);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  }
};

run();
