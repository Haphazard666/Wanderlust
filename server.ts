import express from "express";
import path from "path";

async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  const PORT = Number(process.env.PORT) || 3000;

  // Security headers compatible with Firebase Auth popup & Google Sign-In
  app.use((req, res, next) => {
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; " +
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://accounts.google.com https://apis.google.com https://*.google.com https://*.googleapis.com https://*.gstatic.com https://*.firebaseapp.com https://*.web.app https://unpkg.com https://esm.sh; " +
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com https://*.gstatic.com https://unpkg.com; " +
      "font-src 'self' https://fonts.gstatic.com data:; " +
      "img-src 'self' data: blob: https:; " +
      "connect-src 'self' https: wss:; " +
      "frame-src 'self' https://accounts.google.com https://*.firebaseapp.com https://*.web.app https://*.firebase.com https://apis.google.com https://*.google.com https://*.googleapis.com; " +
      "child-src 'self' blob: https://accounts.google.com https://*.firebaseapp.com https://*.web.app https://*.firebase.com https://apis.google.com https://*.google.com https://*.googleapis.com; " +
      "worker-src 'self' blob:; " +
      "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.run.app;"
    );
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("X-XSS-Protection", "1; mode=block");
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  // Basic API Health route
  app.get("/api/health", (req, res) => {
    res.json({ status: "Security headers are active!" });
  });

  const isProduction =
    process.env.NODE_ENV === "production" ||
    process.argv[1]?.endsWith(".cjs") ||
    Boolean(process.env.K_SERVICE);

  // Vite middleware for development
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    // For Production: serve static assets while avoiding stale index.html caching
    app.use(express.static(distPath, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith("index.html")) {
          res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
        }
      },
    }));
    
    // Catch-all route to serve the SPA for any unhandled GET requests
    app.use((req, res, next) => {
      if (req.method === 'GET' || req.method === 'HEAD') {
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
        res.sendFile(path.join(distPath, 'index.html'));
      } else {
        next();
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
