/** @type {import('jest').Config} */
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["<rootDir>/tests/rules"],
  testMatch: ["**/*.test.ts"],
  testTimeout: 30000,
};
