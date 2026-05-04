import { describe, expect, it } from "vitest";
import { parseAwsProfileNames } from "../server/aws/profiles";

describe("parseAwsProfileNames", () => {
  it("normalizes config and credentials profile names", () => {
    const names = parseAwsProfileNames(`
[default]
region = eu-west-1

[profile dev]
sso_session = main

[prod-admin]
aws_access_key_id = test
`);

    expect(names).toEqual(["default", "dev", "prod-admin"]);
  });
});

