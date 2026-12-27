// Läuft hier die Kopie der Testversion (Name endet auf -test)? Der Name steht nur in der Adresse der Anfrage.
// Jede Funktion ruft userIdFrom auf, dort wird es gemerkt. Eine laufende Funktion bedient immer nur einen Namen.
let test = false;
export const noteStage = (url: string) => { test = /-test(\/|$)/.test(new URL(url).pathname); };
export const isTest = () => test;
