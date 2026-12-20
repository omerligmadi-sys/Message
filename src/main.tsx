import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';
import { seedDatabase, db, requestPersistentStorage } from './db/db';

async function start() {
  try {
    await db.open();
    await requestPersistentStorage();
    await seedDatabase();
    ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
  } catch (error) {
    const root = document.getElementById('root')!;
    root.innerHTML = '<main style="padding:24px;font:16px system-ui;color:#eee;background:#111;min-height:100vh"><h2>Could not open local app storage</h2><p>Please reload the page. If the issue continues, check browser storage permissions.</p></main>';
    console.error(error);
  }
}
void start();
