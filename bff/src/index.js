const { port } = require("./config");
const { createApp } = require("./app");
const { log } = require("./logger");

// A crash is one fatal line on stdout, then the process ends.
function crash(kind) {
  return (err) => {
    log().fatal(
      { log_event: "bff.crash", err_code: kind, err },
      "Admin BFF crashed"
    );
    process.exit(1);
  };
}

process.on("uncaughtException", crash("uncaught_exception"));
process.on("unhandledRejection", crash("unhandled_rejection"));

createApp().listen(port, () => {
  log().info(
    { log_event: "bff.start", result: "ok" },
    `Admin BFF listening on :${port}`
  );
});
