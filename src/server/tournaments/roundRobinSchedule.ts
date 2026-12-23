// The schedule is pure (no database, no session), so it lives in src/lib where
// the public bracket generator can use it without pulling in server code.
// Re-exported here so server code and its tests keep their imports.
export * from "@/lib/roundRobinSchedule";
