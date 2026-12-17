
# Learnloop

A course platform where students buy and take video courses, and instructors build, publish and track their own.

**Live site:** [https://learnloop-devsedoc.vercel.app](https://learnloop-devsedoc.vercel.app)

**Built with React, Node.js, Express, and MongoDB.**

## Overview

Learnloop is a web-based learning platform with separate experiences for students and instructors. Students can explore courses and manage their learning, while instructors can create and manage course content.

This project uses a React frontend and an Express backend connected to MongoDB.

## Background

This project started from a MERN course. I then redesigned every page (new UI, responsive course player, settings, course editor and auth screens), fixed bugs I found along the way, and fixed the catalogue API.

## Features

- **Authentication:** User registration, login, email verification, and password recovery.
- **Course discovery:** Browse available courses and view course details.
- **Student dashboard:** Access profile information and enrolled-course features.
- **Instructor dashboard:** Create, edit, and manage courses and learning content.
- **Course content:** Organize courses into sections and subsections.
- **Media uploads:** Cloudinary integration for supported media uploads.
- **Email notifications:** Email verification and account-related notifications.
- **Reviews and ratings:** Students rate courses and leave a review.
- **AI course drafting:** In the course editor, instructors can draft the short description and "what you'll learn" points from the course title, then edit them before saving.
- **Responsive interface:** React-based user interface styled with Tailwind CSS.

> Payment integration is currently disabled unless valid Razorpay credentials are configured.

## AI in this project

### In the product

The course editor has a **Draft description with AI** button under the title field.

- The browser never sees the API key. The button calls `POST /api/v1/ai/course-draft` on the Express server, and only signed-in instructors can use it.
- The prompt asks for a short card description and 4 to 6 learning points, each starting with a verb, with no hype words and nothing the title doesn't support.
- The response is constrained to a JSON schema, so the form always gets a `description` string and a list of points it can drop straight into the fields.
- The draft only fills the fields. The instructor reads and edits it before anything is saved, and the button asks before it overwrites text they already wrote.
- Without `ANTHROPIC_API_KEY` in `server/.env`, `GET /api/v1/ai/status` reports the feature as off and the button is hidden. Nothing else changes.

Code: `server/controllers/Ai.js`, `server/routes/Ai.js`, `src/services/operations/aiAPI.js` and `CourseInformationForm.jsx`.

### In how it was built

I use AI coding assistants as part of my day-to-day UI work on this project: to find my way around code I didn't write, to plan a change before making it, and to draft components that I then review, test and adjust. Every change still goes through me, and through Git on its own branch.

## Tech Stack

| Area | Technologies |
|---|---|
| Frontend | React, Redux Toolkit, Tailwind CSS |
| Backend | Node.js, Express.js |
| Database | MongoDB, Mongoose |
| Authentication | JWT, bcrypt |
| Email | Nodemailer |
| Media storage | Cloudinary |
| Payments | Razorpay integration (optional configuration) |
| AI | Anthropic API with structured JSON output (optional configuration) |
| Development tools | Git, npm, Nodemon |

## Project Structure

```text
learnloop/
├── public/
├── src/
│   ├── components/
│   ├── pages/
│   ├── services/
│   ├── slices/
│   └── utils/
├── server/
│   ├── config/
│   ├── controllers/
│   ├── mail/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   └── utils/
├── .gitignore
├── package.json
└── README.md
```

## Getting Started

### Prerequisites

Install the following:

- Node.js and npm
- A MongoDB database (MongoDB Atlas or a local MongoDB instance)
- Git

Optional services such as Cloudinary, Gmail SMTP, and Razorpay require their own credentials.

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

Create the required environment files locally. Use the provided example configuration as a reference:

```text
server/.env.example
```

Create `server/.env` and configure the variables required by the backend, such as:

```env
PORT=4000
MONGODB_URL=your_mongodb_connection_string
JWT_SECRET=your_private_jwt_secret
MAIL_HOST=smtp.gmail.com
MAIL_USER=your_email_address
MAIL_PASS=your_email_app_password
```

To turn on AI course drafting, also set `ANTHROPIC_API_KEY`. Configure any additional Cloudinary and payment variables required by the features you want to enable. Check the backend configuration files for their exact variable names.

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

## Environment Configuration

Keep private configuration in local `.env` files. These files should remain excluded from version control.

For a fresh installation, use the example environment file to understand which settings need to be configured. Never copy production credentials into the repository.

## Future Improvements

- Deploy the frontend and backend with production-ready environment configuration.
- Add automated tests for authentication and course-management workflows.
- Improve API validation, error handling, and security.
- Add a public demo with sample courses and screenshots.
- Improve accessibility and mobile responsiveness.
- Add CI checks for formatting, linting, and builds.

## Author

**Devang Sharma**

GitHub: [@devsedoc](https://github.com/devsedoc)

## License and Attribution

Review the original project's license and attribution requirements before redistributing or publishing a modified version. Add the applicable license information here.

---

*An educational full-stack web development project focused on course management, authentication, and online learning workflows.*