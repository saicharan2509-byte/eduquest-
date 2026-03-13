import express from "express";
import { createServer as createViteServer } from "vite";
import { OAuth2Client } from "google-auth-library";
import cookieSession from "cookie-session";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

// Cookie configuration for iframe context
app.use(
  cookieSession({
    name: "session",
    keys: [process.env.SESSION_SECRET || "eduquest-secret"],
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    secure: true,
    sameSite: "none",
    httpOnly: true,
  })
);

app.use(express.json());

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const APP_URL = process.env.APP_URL || `http://localhost:${PORT}`;

const client = new OAuth2Client(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET);

// API Routes
app.get("/api/auth/google/url", (req, res) => {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    return res.status(500).json({ error: "Google OAuth credentials not configured." });
  }

  const redirectUri = `${APP_URL}/auth/google/callback`;
  const url = client.generateAuthUrl({
    access_type: "offline",
    scope: [
      "https://www.googleapis.com/auth/userinfo.profile",
      "https://www.googleapis.com/auth/userinfo.email",
    ],
    redirect_uri: redirectUri,
  });

  res.json({ url });
});

app.get("/auth/google/callback", async (req, res) => {
  const code = req.query.code as string;
  const redirectUri = `${APP_URL}/auth/google/callback`;

  try {
    const { tokens } = await client.getToken({
      code,
      redirect_uri: redirectUri,
    });
    client.setCredentials(tokens);

    // Get user info
    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token!,
      audience: GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();

    // Store user in session
    if (req.session) {
      req.session.user = payload;
    }

    // Send success message to parent window and close popup
    res.send(`
      <html>
        <body>
          <script>
            if (window.opener) {
              window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS', user: ${JSON.stringify(payload)} }, '*');
              window.close();
            } else {
              window.location.href = '/';
            }
          </script>
          <p>Authentication successful. This window should close automatically.</p>
        </body>
      </html>
    `);
  } catch (error) {
    console.error("Google OAuth Error:", error);
    res.status(500).send("Authentication failed.");
  }
});

app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body;
  // Mock validation
  if (email && password) {
    const user = {
      email,
      name: email.split("@")[0],
      given_name: email.split("@")[0],
      picture: null,
    };
    if (req.session) {
      req.session.user = user;
    }
    return res.json({ user });
  }
  res.status(400).json({ error: "Email and password required" });
});

app.post("/api/auth/signup", (req, res) => {
  const { email, password, name } = req.body;
  // Mock validation
  if (email && password && name) {
    const user = {
      email,
      name,
      given_name: name.split(" ")[0],
      picture: null,
    };
    if (req.session) {
      req.session.user = user;
    }
    return res.json({ user });
  }
  res.status(400).json({ error: "All fields are required" });
});

app.get("/api/auth/me", (req, res) => {
  if (req.session && req.session.user) {
    res.json({ user: req.session.user });
  } else {
    res.status(401).json({ error: "Not authenticated" });
  }
});

app.post("/api/auth/logout", (req, res) => {
  if (req.session) {
    req.session = null;
  }
  res.json({ success: true });
});

// Vite middleware for development
async function setupVite() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static("dist"));
    app.get("*", (req, res) => {
      res.sendFile("dist/index.html", { root: "." });
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

setupVite();
