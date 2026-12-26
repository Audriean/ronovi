@echo off
title Reset the Rovix password
cd /d "%~dp0"
if not exist "dev\accounts.mjs" (
  echo Put this file in the same folder as "Start Rovix.bat", then open it again.
  pause
  exit /b 1
)
node --disable-warning=ExperimentalWarning --input-type=module -e "import { randomInt } from 'node:crypto'; import { writeFileSync } from 'node:fs'; const { get, run } = await import('./dev/db.mjs'); const { hashPassword } = await import('./dev/accounts.mjs'); const { dataDir } = await import('./dev/sqlite.mjs'); const user = get('SELECT id FROM users WHERE username = ?', 'Rovix'); if (user) { const password = 'rovix-' + Array.from({ length: 10 }, () => randomInt(2, 10)).join(''); run('UPDATE users SET passwordHash = ? WHERE id = ?', await hashPassword(password), user.id); writeFileSync(dataDir + '/first-login.txt', 'Username: Rovix\nPassword: ' + password + '\n', { mode: 0o600 }); console.log('\nYour new login:\n\nUsername: Rovix\nPassword: ' + password + '\n') } else console.log('There is no Rovix account in this folder yet. Open Start Rovix.bat first.')"
pause
