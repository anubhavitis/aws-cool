import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HeaderControls } from "../src/components/HeaderControls";

describe("HeaderControls", () => {
  it("keeps header controls compact and icon-only where possible", () => {
    render(
      <HeaderControls
        profiles={["default"]}
        profile="default"
        region="eu-west-1"
        vpcs={[{ id: "vpc-1", label: "main-vpc", description: "10.0.0.0/16" }]}
        selectedVpcId="vpc-1"
        eksClusters={[{ id: "eks:platform", label: "platform", description: "ACTIVE" }]}
        selectedEksId=""
        loading={false}
        onProfileChange={() => undefined}
        onRegionChange={() => undefined}
        onVpcChange={() => undefined}
        onEksChange={() => undefined}
        onRefresh={() => undefined}
      />
    );

    expect(screen.getByText("AWS Cool")).toBeInTheDocument();
    expect(screen.getByLabelText("AWS profile")).toHaveClass("select-profile");
    expect(screen.getByLabelText("AWS region")).toHaveClass("select-region");
    expect(screen.getByLabelText("VPC")).toHaveClass("select-vpc");
    expect(screen.getByLabelText("EKS cluster")).toHaveClass("select-eks");
    expect(screen.getByRole("option", { name: "All EKS clusters" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "platform (ACTIVE)" })).toBeInTheDocument();

    const refresh = screen.getByRole("button", { name: "Refresh topology" });
    expect(refresh).toHaveClass("button-icon", "refresh-button");
    expect(refresh).toHaveTextContent("");
  });
});
