import { getSessionUser } from "@/server/auth/session";

import { makeAction } from "./_wrap";

export const action = makeAction(getSessionUser);
