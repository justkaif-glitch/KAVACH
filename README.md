# KAVACH — Team Black Clover

**Offline payment-verification practice app** built as a local learning and demonstration prototype.

> **Important:** KAVACH is an offline demo. It is not connected to any bank, wallet, UPI network, or live payment-provider API. A “verified” result means that a sample screenshot matched a locally generated, signed test alert. No real funds are checked or transferred. Never use this demo result to accept a real payment or release goods.

## Demo screenshot

![KAVACH Payment Desk](docs/screenshots/payment-desk.webp)

The screenshot shows the local Payment Desk, a locally signed test alert, sample upload controls, and a duplicate-claim warning. The interface itself labels the alert as a test and the workspace as an offline demo.

## Features

- Local web-based payment desk.
- PNG/JPEG screenshot upload and OCR-based extraction using Tesseract.js.
- Extraction of a transaction reference, amount, and payee from the demo image.
- Comparison against a locally generated signed test alert.
- Duplicate transaction-reference and order checks in a local SQLite database.
- Signed demo receipts and receipt-chain integrity checking.
- Signed-alert inspection and test scenarios.
- English/Hindi voice output where supported by the local browser and operating system.
- Automated Node.js tests.

## Technology

- **Frontend:** HTML, CSS, JavaScript
- **Backend:** Node.js built-in HTTP server
- **OCR:** Tesseract.js with English language data
- **Data storage:** SQLite through Node.js `node:sqlite`
- **Cryptography:** Node.js Web Crypto / `node:crypto` and local DKIM test signatures
- **Email message generation:** Nodemailer stream transport

## Requirements

- Windows, macOS, or Linux with **Node.js 22.19 or newer**. Node.js 22.24.0 was bundled with the original Windows demo and is suitable for this project.
- npm (included with Node.js).
- A modern browser such as Chrome or Edge.

## Run locally

1. Download or clone this repository.
2. Open the repository folder in VS Code or a terminal.
3. Install the dependencies:

   ```bash
   npm ci
   ```

4. Run the automated tests:

   ```bash
   npm test
   ```

5. Start the local application:

   ```bash
   npm start
   ```

6. Open **http://127.0.0.1:5188/** in your browser.
7. Keep the terminal open while using KAVACH. Press `Ctrl+C` in the terminal to stop it.

On Windows, after installing dependencies, you can also double-click `START.cmd` to launch the app or `TEST.cmd` to run the tests.

## Try the demo

1. Open **Test lab** and run the six sample checks.
2. Open **Payment desk** and choose **New sample** to generate a local test alert.
3. Choose the **Matching** sample and select **Verify payment**.
4. Review the demo result and the receipt created in **Receipts**.
5. Try **Edited amount**, **Wrong shop**, and **Cropped** to see how mismatches are handled.
6. Submit the same sample again with another order to see the duplicate-claim warning.
7. Open **Signed alert** to inspect the local test signature.
8. Open **Receipts** and use **Verify chain** to check the local receipt chain.

All sample amounts and transaction references are fictional training data.

## Project structure

```text
Kavach/
├── public/
│   ├── assets/
│   ├── index.html       # User interface
│   ├── style.css        # Styling and responsive layout
│   ├── app.js           # Browser-side application logic
│   └── sample.js        # Watermarked demo images
├── src/
│   ├── start.cjs        # Local HTTP server and API routes
│   ├── scan.cjs         # OCR and field extraction
│   └── store.cjs        # Local test alerts, SQLite, duplicate checks, receipts
├── tests/
│   ├── checks.cjs       # Automated tests
│   └── sample.png       # OCR test image
├── notices/             # Third-party font and icon notices
├── docs/
│   └── screenshots/
│       └── payment-desk.webp
├── package.json
├── package-lock.json
├── START.cmd
├── TEST.cmd
└── README.md
```

## Data, privacy, and limitations

- On first run, KAVACH creates a `private-data/` folder locally. It stores demo alerts, receipt records, a local SQLite database, and private test keys.
- The `private-data/` folder is excluded from Git by `.gitignore`. Do not upload or share it.
- Uploaded images are processed locally for OCR and are not stored in the application's database.
- The DKIM signature is generated and verified using a local demo sender and locally held test keys. It is not a bank signature.
- There is no live bank verification, payment settlement check, UPI integration, or cloud key-management service.
- Duplicate protection applies to the local database only. It is not a permanent or tamper-proof audit system.
- OCR can misread unclear or cropped images. Use only fictional sample data for demonstrations.
- Do not enter real customer payment screenshots, personal data, OTPs, UPI PINs, or banking credentials.

## Responsible presentation

When demonstrating KAVACH, describe it as an **offline payment-verification practice prototype**. Clearly distinguish working local demo functionality from future integrations. Do not describe sample results, test counts, or local signatures as bank-confirmed payments or production fraud-detection performance. Follow the rules of any hackathon or event when disclosing AI assistance and project contributions.

## Team

**Team Black Clover**  
**Project: KAVACH**

---

*Built for learning, experimentation, and demonstration with fictional data.*
