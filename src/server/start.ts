import { start } from "./listen.js";
import { failure } from "../shared/config.js";
start().catch(failure);
