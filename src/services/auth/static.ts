import {makeAuth} from "."

// Do not import directly; used by the better-auth generator
export const auth = await makeAuth()
