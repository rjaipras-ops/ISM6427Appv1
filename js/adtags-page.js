// The Google Ads tag on the pages outside the app (city, review and information pages). See js/adtags.js.
import { tagsAllowed, startGoogle } from "./adtags.js";

if (tagsAllowed()) (window.requestIdleCallback || ((fn) => setTimeout(fn, 1000)))(startGoogle, { timeout: 3000 });
