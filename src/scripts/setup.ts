import { setup } from "./accounts.js";
import { failure } from "../shared/config.js";
setup().catch(failure);
