# Fuel Tracker

Phone app for the **Bahrain Fuel Tracker** Google Sheet. The sheet stays the master copy.

App (GitHub Pages) → Apps Script inside the sheet → Refuel Log

## Set up
### 1. The sheet (on a computer)
1. Open the sheet, then **Extensions > Apps Script**.
2. Replace everything in `Code.gs` with `Code.gs` (kept in the project files, not in this public repository), then save.
3. Choose **setup**, click **Run**, and allow access. Copy **YOUR APP KEY** from the Execution log.
4. **Deploy > New deployment > Web app**. Execute as **Me**, access **Anyone**. Copy the link ending in `/exec`.

"Anyone" lets the phone reach the script. Requests without your key are refused.

### 2. The phone
1. Open the app address. On Android use Chrome, menu, **Install app**. On iPhone use Safari, Share, **Add to Home Screen**.
2. Open the app, go to **Settings**, paste the link and key.

### 3. SMS (optional)
Follow the steps in the app under **Settings > Catch refuel SMS automatically**.
Only petrol station payments are kept. You confirm the car and fuel before anything goes in the log.

## Good to know
- The script writes only Date, Car, Fuel Type, Amount Paid, Full Tank? and Notes. It never changes prices or formulas.
- The log is kept in date order because its formulas look at the rows above.
- With no signal, changes wait on the phone and are sent later.
- After changing `Code.gs`: **Deploy > Manage deployments > edit > New version**.
- After changing the app: raise `CACHE` in `sw.js`.

