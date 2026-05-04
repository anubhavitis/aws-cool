import { Eye, Network } from "lucide-react";
import type { TopologyGraph } from "../domain/topology";
import type { VisibilityKey, VisibilityState } from "../domain/visibility";
import { Checkbox } from "./ui/checkbox";

type VisibilityPanelProps = {
  graph: TopologyGraph | null;
  visibility: VisibilityState;
  onChange: (key: VisibilityKey, value: boolean) => void;
};

const nodeOptions: Array<{ key: VisibilityKey; label: string; description: string }> = [
  { key: "zones", label: "Availability zones", description: "Show AZ lanes inside VPCs" },
  { key: "subnets", label: "Subnets", description: "Show public and private subnet blocks" },
  { key: "gateways", label: "Gateways", description: "Show NAT, IGW, VPN and customer gateways" },
  { key: "routeTables", label: "Route tables", description: "Show route table resources" },
  { key: "interfaces", label: "Compute details", description: "Show ENI groups and node groups" },
  { key: "security", label: "Security groups", description: "Show security group summaries" }
];

const edgeOptions: Array<{ key: VisibilityKey; label: string; description: string }> = [
  { key: "appEdges", label: "App links", description: "Show application placement links" },
  { key: "routeEdges", label: "Route lines", description: "Show inferred route direction" },
  { key: "attachmentEdges", label: "Attachment lines", description: "Show AWS attachment relationships" }
];

export function VisibilityPanel({ graph, visibility, onChange }: VisibilityPanelProps) {
  return (
    <aside className="visibility-panel">
      <div className="visibility-header">
        <Eye size={16} aria-hidden="true" />
        <div>
          <h2>View</h2>
          <p>{graph ? `${graph.nodes.length} resources discovered` : "Refresh to load topology"}</p>
        </div>
      </div>
      <VisibilityGroup title="Resources" options={nodeOptions} visibility={visibility} onChange={onChange} />
      <VisibilityGroup title="Lines" options={edgeOptions} visibility={visibility} onChange={onChange} />
      <div className="view-note">
        <Network size={15} aria-hidden="true" />
        <span>Overview keeps only VPCs, external networks and EKS clusters visible.</span>
      </div>
    </aside>
  );
}

function VisibilityGroup({
  title,
  options,
  visibility,
  onChange
}: {
  title: string;
  options: Array<{ key: VisibilityKey; label: string; description: string }>;
  visibility: VisibilityState;
  onChange: (key: VisibilityKey, value: boolean) => void;
}) {
  return (
    <section className="visibility-group">
      <h3>{title}</h3>
      {options.map((option) => (
        <label key={option.key} className="visibility-option">
          <Checkbox
            checked={visibility[option.key]}
            onChange={(event) => onChange(option.key, event.target.checked)}
          />
          <span>
            <strong>{option.label}</strong>
            <small>{option.description}</small>
          </span>
        </label>
      ))}
    </section>
  );
}
