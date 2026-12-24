# Learnloop

A course platform where students buy and take video courses, and instructors build, publish and track their own.

**Live site:** [https://learnloop-devsedoc.vercel.app](https://learnloop-devsedoc.vercel.app)

**Built with React, Node.js, Express, and MongoDB.**

## Overview

Learnloop is a web-based learning platform with separate experiences for students and instructors. Students can explore courses and manage their learning, while instructors can create and manage course content.

This project uses a React frontend and an Express backend connected to MongoDB.

## Try it

On the [login page](https://learnloop-devsedoc.vercel.app/login), choose **Try the demo account**. It opens a shared student account with two courses, no sign-up needed. The server stops that account from changing its details, paying or posting reviews.

The backend is on a free plan that sleeps when idle, so the first visit can take up to a minute.

## Background

This project started from a MERN course (the StudyNotion project). I then redesigned every page (new UI, responsive course player, settings, course editor and auth screens), fixed bugs I found along the way, and fixed the catalogue API.

Security bugs I found and fixed in the original code:

- **Password hashes in API responses.** User objects were sent back with the password hash and reset token. The User model now removes them in a `toJSON` transform, so they never leave the server.
- **Faulty instructor approval check.** Signup compared an empty string to `"Instructor"`, so every new user was marked approved. It now checks `accountType`.

## Features

- **Authentication:** User registration, login, email verification, and password recovery.
- **Course discovery:** Browse available courses and view course details.
- **Student dashboard:** Access profile information and enrolled-course features.
- **Instructor dashboard:** Create, edit, and manage courses and learning content.
- **Course content:** Organize courses into sections and subsections.
- **Media uploads:** Cloudinary integration for supported media uploads.
- **Email notifications:** Email verification and account-related notifications.
- **Payments:** Razorpay checkout. The server records what each order is for, checks the signature and the captured payment with Razorpay, and enrolls the student only in the courses on that order.
- **Reviews and ratings:** Students rate courses and leave a review.
- **AI course drafting:** In the course editor, instructors can draft the short description and "what you'll learn" points from the course title, then edit them before saving.
- **Responsive interface:** React-based user interface styled with Tailwind CSS.

> To use payments, set your own Razorpay keys (`RAZORPAY_KEY`, `RAZORPAY_SECRET`) on the server. The site gets the public key from the server, so it needs no key of its own. Use test keys (`rzp_test_...`) unless you mean to take real money.

## Deployment

- **Frontend:** Vercel
- **Backend:** Render

Render's free tier blocks SMTP ports, so in production email is sent through the Gmail API over HTTPS. When the Gmail API variables are not set (for example, locally), it falls back to Gmail SMTP through Nodemailer.

## AI in this project

### In the product

The course editor has a **Draft description with AI** button under the title field.

**Try it:** sign up on the [live site](https://learnloop-devsedoc.vercel.app) as an **Instructor**, open **Add Course**, type a title and click the button. Student accounts don't see the course editor.

- The browser never sees the API key. The button calls `POST /api/v1/ai/course-draft` on the Express server, and only signed-in instructors can use it.
- The prompt asks for a short card description and 4 to 6 learning points, each starting with a verb, with no hype words and nothing the title doesn't support.
- The response is constrained to a JSON schema, so the form always gets a `description` string and a list of points it can drop straight into the fields.
- The draft only fills the fields. The instructor reads and edits it before anything is saved, and the button asks before it overwrites text they already wrote.
- It works with a free Google Gemini key (`GEMINI_API_KEY`) or a paid Anthropic key (`ANTHROPIC_API_KEY`). Gemini is called through its REST API with `fetch`, so no extra package is needed.
- With neither key in `server/.env`, `GET /api/v1/ai/status` reports the feature as off and the button is hidden. Nothing else changes.

Code: `server/controllers/Ai.js`, `server/routes/Ai.js`, `src/services/operations/aiAPI.js` and `CourseInformationForm.jsx`.

### In how it was built

I use AI coding assistants as part of my day-to-day UI work on this project: to find my way around code I didn't write, to plan a change before making it, and to draft components that I then review, test and adjust. Every change still goes through me, and through Git on its own branch.

## Tech Stack

| Area | Technologies |
|---|---|
| Frontend | React, Redux Toolkit, Tailwind CSS |
| Backend | Node.js, Express.js |
| Database | MongoDB, Mongoose |
| Authentication | JWT, bcrypt, OTP email verification |
| Email | Gmail API (production), Nodemailer SMTP (local fallback) |
| Media storage | Cloudinary |
| Payments | Razorpay |
| AI | Google Gemini API (free tier) or Anthropic API, with structured JSON output (optional) |
| Hosting | Vercel (frontend), Render (backend) |
| Development tools | Git, npm, Nodemon |

## Project Structure

```text
learnloop/
├── public/
├── src/
│ ├── components/
│ ├── pages/
│ ├── services/
│ ├── slices/
│ └── utils/
├── server/
│ ├── config/
│ ├── controllers/
│ ├── mail/
│ ├── middleware/
│ ├── models/
│ ├── routes/
│ └── utils/
├── .gitignore
├── package.json
└── README.md
```

## Getting Started

### Prerequisites

Install the following:

- Node.js 20.19 or newer, and npm
- A MongoDB database (MongoDB Atlas or a local MongoDB instance)
- Git

Optional services such as Cloudinary, Gmail (API or SMTP), and Razorpay require their own credentials.

### 1. Clone the repository

```bash
git clone https://github.com/devsedoc/learnloop.git
cd learnloop
```

### 2. Install dependencies

Install the frontend dependencies from the project root:

```bash
npm install
```

Install the backend dependencies:

```bash
cd server
npm install
cd ..
```

### 3. Configure environment variables

Copy `server/.env.example` to `server/.env` and fill in the values. The main ones:

```env
PORT=4000
MONGODB_URL=your_mongodb_connection_string
JWT_SECRET=your_private_jwt_secret

# Local email (Gmail SMTP)
MAIL_USER=your_email_address
MAIL_PASS=your_email_app_password

# Production email (Gmail API over HTTPS); if these are set, they are used instead of SMTP
GMAIL_CLIENT_ID=your_google_oauth_client_id
GMAIL_CLIENT_SECRET=your_google_oauth_client_secret
GMAIL_REFRESH_TOKEN=your_refresh_token
MAIL_FROM=you@gmail.com
```

Cloudinary, Razorpay, `FRONTEND_URL` and `CORS_ORIGINS` are also listed in `server/.env.example`. To turn on AI course drafting, also set `GEMINI_API_KEY` (free from Google AI Studio).

**Never commit real passwords, API secrets, database connection strings, or private tokens to GitHub.**

### 4. Start the application

From the project root:

```bash
npm run dev
```

The development servers should be available at:

- Frontend: http://localhost:3000
- Backend: http://localhost:4000

Make sure MongoDB is reachable and the required environment variables are configured before testing backend features.

## Tests

The server tests cover payment verification and check that passwords and tokens stay out of the logs. Razorpay and email are faked, and MongoDB must be running on your computer:

```bash
cd server
npm test
```

They use a temporary database and delete it afterwards. If MongoDB isn't on port 27017, set `TEST_MONGODB_URL`.

## Environment Configuration

Keep private configuration in local `.env` files. These files should remain excluded from version control.

For a fresh installation, use the example environment file to understand which settings need to be configured. Never copy production credentials into the repository.

## Future Improvements

- Add an admin flow to approve new instructors (the `approved` flag is now set correctly but not yet checked anywhere).
- Add automated tests for authentication and course-management workflows.
- Improve API validation and error handling.
- Add screenshots.
- Improve accessibility.
- Add CI checks for formatting, linting, and builds.

## Author

**Devang Sharma**

GitHub: [@devsedoc](https://github.com/devsedoc)

## Attribution

This project started from the StudyNotion project in a MERN course. Check the original course's terms before reusing that code.

---

*An educational full-stack web development project focused on course management, authentication, and online learning workflows.*
