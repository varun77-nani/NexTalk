# NexTalk

NexTalk is a real-time chat application built using the MERN stack and Socket.IO. Users can chat with each other, see online status and get typing updates.

The project has two separate parts: a React frontend and a Node.js backend. Both can be developed and deployed independently.

## Tech Stack

- **Frontend:** React, Vite
- **Backend:** Node.js, Express.js
- **Database:** MongoDB, Mongoose
- **Real-time:** Socket.IO
- **Authentication:** JWT, HttpOnly cookies, Firebase Google Sign-In, TOTP two-factor authentication
- **File storage:** MongoDB GridFS for authenticated chat attachments and profile/group pictures

## Chat Features

- One-to-one and group conversations with real-time messages.
- Group admins can update group names, descriptions, and pictures and add or remove members. Members can leave groups. Group messages show sender names and avatars.
- Users can preview profile pictures by clicking them and edit their display name or picture from the chat sidebar; email addresses are view-only.
- Unread message counts and latest-message previews are shown for direct and group conversations.
- In-app previews appear for incoming messages. Browser notifications can be enabled from the chat sidebar.
- Share images, videos, and documents (PDF, text, CSV, DOC, DOCX, XLSX, PPTX). Uploads are limited to 10 MB per file and checked against their filename, MIME type, and file signature. Images and videos preview inline; documents can be downloaded.
- Attachments are stored in MongoDB GridFS and can only be viewed or downloaded by current conversation members.

## Prerequisites

- Node.js 20 or later
- npm
- MongoDB or MongoDB Atlas

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/varun77-nani/NexTalk
cd NexTalk
```

### 2. Install dependencies

Run these commands from the project root:

```bash
npm install
npm --prefix client install
npm --prefix server install
```

### 3. Environment Setup

Create a `.env` file inside the `server` folder using `.env.example` as a reference.

Configure the following:

- MongoDB connection string
- JWT secret (at least 32 characters)
- `CLIENT_URL` with your allowed frontend URLs

For Google Sign-In, add these backend variables:

- `FIREBASE_PROJECT_ID`
- `FIREBASE_SERVICE_ACCOUNT_JSON`

The service account JSON must be kept private and should never be pushed to GitHub.

To enable authenticator-app two-factor authentication, set `TOTP_ENCRYPTION_KEY` in `server/.env` and in the backend's Render environment. Generate a unique, private 32-byte key encoded as Base64 with:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

The output must decode from Base64 to exactly 32 bytes. Keep this key backed up and unchanged: it encrypts TOTP secrets stored in MongoDB. Losing or rotating it prevents users from verifying their existing authenticator secrets. Use a different key for each environment and never commit the generated value.

Inside the `client` folder, create a `.env` file using the provided example. Add your Firebase web configuration and local Socket.IO URL.

Google Sign-In must also be enabled in Firebase Authentication, and your frontend domains must be added to Firebase's authorized domains.

The `VITE_FIREBASE_*` variables are frontend configuration values. Never put Firebase Admin credentials in the frontend.

## Running Locally

Make sure MongoDB is running, then execute:

```bash
npm run dev
```

The application runs at:

- Frontend: http://localhost:5173
- Backend: http://localhost:5000

To start them separately:

```bash
npm run dev:client
npm run dev:server
```

## Deployment on Render

NexTalk uses two separate Render services.

### Frontend – Static Site

| Setting | Value |
|---|---|
| Root Directory | `client` |
| Build Command | `npm ci && npm run build` |
| Publish Directory | `dist` |

Add these environment variables:

| Variable | Value |
|---|---|
| `VITE_API_URL` | `https://nextalk-backend-xax9.onrender.com/api` |
| `VITE_SOCKET_URL` | `https://nextalk-backend-xax9.onrender.com` |
| `VITE_FIREBASE_API_KEY` | Firebase web API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | `nextalk-e3f31.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | `nextalk-e3f31` |
| `VITE_FIREBASE_STORAGE_BUCKET` | `nextalk-e3f31.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `341005083896` |
| `VITE_FIREBASE_APP_ID` | Firebase web app ID |

Add this rewrite rule under Redirects/Rewrites:

| Source | Destination | Action |
|---|---|---|
| `/*` | `/index.html` | Rewrite |

### Backend – Web Service

| Setting | Value |
|---|---|
| Root Directory | `server` |
| Build Command | `npm install` |
| Start Command | `npm start` |

Set these variables in the Render backend service's **Environment** settings:

| Variable | Requirement |
|---|---|
| `MONGO_URI` | Required; MongoDB connection string |
| `JWT_SECRET` | Required; private random value of at least 32 characters |
| `CLIENT_URL` | Required; allowed frontend origin(s), comma-separated if needed |
| `NODE_ENV` | Set to `production` for secure cross-site authentication cookies |
| `TOTP_ENCRYPTION_KEY` | Required for 2FA; unique Base64-encoded random 32-byte key generated with the command above |
| `FIREBASE_PROJECT_ID` | Required for Google Sign-In |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Required for Google Sign-In; private Firebase Admin service-account JSON |

Render supplies `PORT` to the backend automatically; do not hardcode it. After adding or changing environment variables, save the settings and redeploy/restart the backend. The server logs a warning if the TOTP key is missing or malformed, and the setup endpoint returns a specific configuration error without exposing any key material.

After deploying the frontend, make sure its Render URL is included in the backend's `CLIENT_URL`.

Any changes to `VITE_*` variables require a new frontend build.

## Project Structure

```text
NexTalk/
├── client/
│   └── src/
│       ├── api/
│       ├── components/
│       ├── context/
│       ├── hooks/
│       ├── pages/
│       ├── socket/
│       └── utils/
├── server/
│   └── src/
│       ├── config/
│       ├── controllers/
│       ├── middleware/
│       ├── models/
│       ├── routes/
│       ├── services/
│       ├── sockets/
│       └── utils/
└── package.json
```

## How It Works

- **Authentication:** Handles registration, login, logout and Google Sign-In.
- **Conversations:** Loads chat lists and message history through REST APIs.
- **Messaging:** Uses Socket.IO for real-time message delivery.
- **Typing indicators:** Shows when another user is typing.
- **Online status:** Tracks when users connect and disconnect.

The backend uses routes and controllers to handle requests. Services contain the main application logic, while MongoDB stores users, conversations and messages.

## Message Flow

When a user sends a message:

```text
MessageInput.jsx
      |
      v
useChat.sendMessage()
      |
      v
socket.emit("message:send")
      |
      v
sockets/chatHandler.js
      |
      v
messageService.createMessage()
      |
      v
Save message in MongoDB
      |
      v
Emit "message:new"
      |
      v
Update messages in React
```

Both REST and Socket.IO message sending use the same `messageService.createMessage()` function.

## API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/signup` | Register |
| POST | `/api/auth/login` | Email/password login |
| POST | `/api/auth/google` | Google Sign-In |
| POST | `/api/auth/logout` | Logout |
| GET | `/api/auth/me` | Get current user |
| GET | `/api/users` | Search users |
| PATCH | `/api/users/me` | Update profile details or remove a profile picture |
| PUT | `/api/users/me/avatar` | Upload a profile picture and update the display name |
| GET | `/api/conversations` | Get conversations |
| POST | `/api/conversations` | Create conversation |
| POST | `/api/conversations/groups` | Create a group (creator becomes admin) |
| PATCH | `/api/conversations/:conversationId/group` | Update group name or description (admin only) |
| PUT | `/api/conversations/:conversationId/avatar` | Upload a group picture (admin only) |
| DELETE | `/api/conversations/:conversationId/avatar` | Remove a group picture (admin only) |
| POST | `/api/conversations/:conversationId/members` | Add group members (admin only) |
| DELETE | `/api/conversations/:conversationId/members/:memberId` | Remove a member (admin only) or leave |
| GET | `/api/messages/:conversationId` | Get messages |
| POST | `/api/messages/:conversationId` | Send message |
| POST | `/api/messages/:conversationId/files` | Upload an attachment as a raw request body |
| GET | `/api/media/:fileId` | View an attachment |
| GET | `/api/media/:fileId/download` | Download an attachment |

## Socket.IO Events

**Client to server:**
- `conversation:join`
- `conversation:leave`
- `message:send`
- `typing:start`
- `typing:stop`

**Server to client:**
- `message:new`
- `typing:update`
- `presence:online`
- `presence:offline`
- `message:error`
- `conversation:updated`
- `user:updated` (public profile fields for connected conversation members)
- `conversation:removed`

## Authentication and Security

NexTalk uses JWT authentication with HttpOnly cookies. The same authentication is used for REST API requests and Socket.IO connections.

For production, cookies use `SameSite=None; Secure` to support communication between the separately hosted frontend and backend.

Authenticator-app 2FA uses 30-second, six-digit TOTP codes compatible with Google Authenticator and Microsoft Authenticator. TOTP secrets are encrypted at rest; the full session cookie is issued only after successful verification. Login challenges are short-lived, HttpOnly, one-time, and attempt-limited.

Keep database credentials, JWT secrets, the TOTP encryption key and Firebase service account keys private. Never commit actual `.env` files or private credentials to GitHub.

## Tests

Run the backend file-validation tests with:

```bash
npm --prefix server test
```
