# NexTalk

NexTalk is a real-time messaging application built using the MERN stack and Socket.IO. It allows users to communicate through chat, with support for online status and typing indicators.

The project has two separate applications: a React frontend and a Node.js backend. Both can be developed and deployed independently.

## Tech Stack

- **Frontend:** React, Vite
- **Backend:** Node.js, Express.js
- **Database:** MongoDB, Mongoose
- **Real-time communication:** Socket.IO
- **Authentication:** JWT with HttpOnly cookies

## Prerequisites

Make sure you have the following installed:

- Node.js 20 or later
- npm
- MongoDB (local installation or MongoDB Atlas)

## Getting Started

**1. Clone the repository**

```sh
git clone <your-repository-url>
cd NexTalk
```

**2. Install dependencies**

Run these commands from the project root:

```sh
npm install
npm --prefix client install
npm --prefix server install
```

**3. Configure environment variables**

Create a `.env` file inside the `server` directory using `.env.example` as a reference.

Add your MongoDB connection string and a secure JWT secret of at least 32 characters.
Set `CLIENT_URL` to a comma-separated list of allowed frontend origins, such as
`http://localhost:5173,https://<your-render-frontend>.onrender.com`. Configure
this variable in the backend hosting environment as well as in the local `.env`
file.

Set `FIREBASE_PROJECT_ID` and `FIREBASE_SERVICE_ACCOUNT_JSON` on the backend to
enable Google sign-in. Create a Firebase service account key for the project and
store its complete JSON contents in `FIREBASE_SERVICE_ACCOUNT_JSON`; never commit
the service account key. Google sign-in remains disabled until both variables
are configured.
If a verified Google email already belongs to a NexTalk account, Google
sign-in links that Firebase identity to the existing account.

Create `client/.env` from the provided example to configure the local Socket.IO
URL and Firebase web app settings. In Firebase Console, enable Google as an
Authentication provider and add the frontend's local and Render origins to the
authorized domains. The `VITE_FIREBASE_*` values are public web app
configuration; do not put service account credentials in the frontend.
Local development uses the `/api` Vite proxy and the Socket.IO URL in
`client/.env`.

## Deploy the frontend to Render

Create a **Static Site** in Render and connect this repository. Use these settings:

| Setting | Value |
| --- | --- |
| Root Directory | `client` |
| Build Command | `npm ci && npm run build` |
| Publish Directory | `dist` |

Add these environment variables to the Static Site before its first deploy:

| Variable | Value |
| --- | --- |
| `VITE_API_URL` | `https://nextalk-backend-xax9.onrender.com/api` |
| `VITE_SOCKET_URL` | `https://nextalk-backend-xax9.onrender.com` |
| `VITE_FIREBASE_API_KEY` | Firebase web app API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | `nextalk-e3f31.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | `nextalk-e3f31` |
| `VITE_FIREBASE_STORAGE_BUCKET` | `nextalk-e3f31.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `341005083896` |
| `VITE_FIREBASE_APP_ID` | Firebase web app ID |

Add a rewrite rule in the Static Site's **Redirects/Rewrites** settings so
client-side routes load the app:

| Source | Destination | Action |
| --- | --- | --- |
| `/*` | `/index.html` | Rewrite |

After Render gives the frontend its `onrender.com` URL, update the backend's
`CLIENT_URL` environment variable to include that exact origin (alongside any
other origins you still need), then redeploy the backend. The backend must keep
`NODE_ENV=production` so cross-site authentication cookies are sent securely.
Set `FIREBASE_PROJECT_ID=nextalk-e3f31` and `FIREBASE_SERVICE_ACCOUNT_JSON` in
the backend's Render environment settings. Add the frontend Render domain to
Firebase Authentication's authorized domains. Changing any `VITE_*` setting
requires a new frontend build/deploy.

**4. Start the application**

Make sure MongoDB is running, then execute:

```sh
npm run dev
```

The application will be available at:

- Frontend: [http://localhost:5173](http://localhost:5173)
- Backend: [http://localhost:5000](http://localhost:5000)

To start the frontend or backend separately:

```sh
npm run dev:client
npm run dev:server
```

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

The frontend communicates with the backend through REST APIs and Socket.IO.

- **Authentication:** Handles signup, login, logout, and user sessions.
- **Conversations:** Loads conversation lists and message history through REST APIs.
- **Messaging:** Uses Socket.IO to send and receive messages in real time.
- **Typing status:** Notifies other users when someone is typing.
- **Online status:** Keeps track of users connecting and disconnecting.

The backend handles API requests through routes and controllers. Shared business logic is maintained in services, while Socket.IO handles real-time events.

MongoDB stores user accounts, conversations, and messages using Mongoose models.

## Message Flow

When a user sends a message, the following process takes place:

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
Emit "message:new" to conversation room
      |
      v
hooks/useChat.js
      |
      v
Update messages in React
```

Both REST and Socket.IO message sending use the same `messageService.createMessage()` function.

## API Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/auth/signup` | Register a user |
| POST | `/api/auth/login` | Email/password login |
| POST | `/api/auth/google` | Google sign-in using a Firebase ID token |
| POST | `/api/auth/logout` | Logout |
| GET | `/api/auth/me` | Get current user |
| GET | `/api/users` | Search users |
| PATCH | `/api/users/me` | Update profile |
| GET | `/api/conversations` | Get conversations |
| POST | `/api/conversations` | Create a conversation |
| GET | `/api/messages/:conversationId` | Get conversation messages |
| POST | `/api/messages/:conversationId` | Send a message |

## Socket.IO Events

**Client to server:**

- `conversation:join`
- `message:send`
- `typing:start`
- `typing:stop`

**Server to client:**

- `message:new`
- `typing:update`
- `presence:online`
- `presence:offline`
- `message:error`

## Authentication and Security

The application uses JWT authentication with HttpOnly cookies. The same authentication mechanism is used for REST API requests and Socket.IO connections.
For cross-origin frontend and backend deployments, set `NODE_ENV=production` on the backend so auth cookies use `SameSite=None; Secure`. After deploying cookie-setting changes, sign out and sign in again to receive a fresh cookie.

Before deploying the application, configure the allowed origins, environment variables, database credentials, and security settings properly.

## Future Improvements

The application can be extended with additional features such as file sharing, group chats, message reactions, and notifications.
