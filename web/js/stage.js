// The test version is this same app served from the folder /test/ (branch "test", see README "Testversion").
// It shares accounts and data with the live app, but keeps its own sign-in and uses the "-test" copies of the server functions.
export const TEST = new URL("..", import.meta.url).pathname.endsWith("/test/");

/** Name for browser storage. Live and test sit on the same origin, so they would overwrite each other. */
export const local = (key) => (TEST ? "test-" + key : key);

/** Address name of a server function. The Google sign-in returns through the live callback, Google only knows that address. */
export const fnName = (name) => (TEST ? name + "-test" : name);

/** The test version has its own logo (the new design, green), so nobody mixes up the two apps. */
export const LOGO = TEST ? "icons/brand/logo.svg" : "icons/logo.svg";

if (TEST) {
  const mark = document.createElement("div");
  mark.id = "testMark"; mark.textContent = "Test version";
  document.body.append(mark);
}
