import { createArchiveApp } from "./src/archive-app.js";

const port = parsePort(process.env.PORT ?? "3000");
const app = createArchiveApp();

app.listen(port, () => {
  console.log(`Authnest archive is running on port ${port}`);
});

function parsePort(value) {
  const port = Number.parseInt(value, 10);

  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  return port;
}
