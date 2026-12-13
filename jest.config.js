/** @type {import('jest').Config} */
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["<rootDir>"],
  testMatch: ["**/tests/**/*.test.ts"],
  // Testes de regras rodam separados (precisam do emulador): pnpm test:rules
  testPathIgnorePatterns: ["/node_modules/", "<rootDir>/tests/rules/"],
  collectCoverageFrom: [
    "**/*.ts",
    "!**/*.d.ts",
    "!**/node_modules/**",
    "!**/tests/**",
  ],
  moduleFileExtensions: ["ts", "js", "json"],
};
