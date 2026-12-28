import readline from 'node:readline/promises';
import { savePassword } from '../server/auth.js';
import { loadConfig } from '../server/config.js';

const terminal = readline.createInterface({ input: process.stdin, output: process.stdout });
const password = (process.argv[2] ?? (await terminal.question('New access password (at least 6 characters): '))).trim();
terminal.close();

if (password.length < 6) {
  console.error('That password is too short. Nothing was changed.');
  process.exit(1);
}
savePassword(loadConfig().dataDir, password);
console.log('Password saved. Restart the app to use it. Everyone will need to sign in again.');
