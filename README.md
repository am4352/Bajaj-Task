# BFHL Hierarchy Processor

REST API and frontend for the **SRM Full Stack Engineering Challenge**.  
Parses hierarchical node relationships (`X->Y`), detects cycles, builds trees, and visualizes results.

## Quick Start

```bash
npm install
npm start
```

Server runs at `http://localhost:3000` — both API and frontend.

## API

### `POST /bfhl`

**Request:**
```json
{
  "data": ["A->B", "A->C", "B->D", "X->Y", "Y->Z", "Z->X"]
}
```

**Response:** Returns `user_id`, `email_id`, `college_roll_number`, `hierarchies`, `invalid_entries`, `duplicate_edges`, and `summary`.

## Tech Stack

- **Backend:** Node.js + Express
- **Frontend:** Vanilla HTML/CSS/JS
- **Deployment:** Vercel-ready (`vercel.json` included)

## Deploy to Vercel

```bash
npm i -g vercel
vercel --prod
```

## Project Structure

```
├── server.js          # Express API with /bfhl logic
├── public/
│   ├── index.html     # Frontend page
│   ├── style.css      # Glassmorphism dark UI
│   └── script.js      # API interaction & tree rendering
├── package.json
├── vercel.json        # Vercel deployment config
└── .gitignore
```
