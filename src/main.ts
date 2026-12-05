import "./styles.css";
import { App } from "./app";

const app = new App();
if (import.meta.env.DEV) (window as unknown as { radlad: App }).radlad = app; // debugging/tests only
app.start();
