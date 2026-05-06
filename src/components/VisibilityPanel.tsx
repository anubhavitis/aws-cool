import { Eye, Network } from "lucide-react";
import type { TopologyGroupingMode } from "../domain/grouping";
import type { ResourceType, TopologyGraph } from "../domain/topology";
import type { VisibilityKey, VisibilityState } from "../domain/visibility";
import { getResourceVisual, resourceVisualStyle } from "./resourceVisuals";
import { Checkbox } from "./ui/checkbox";
import { Select } from "./ui/select";

type VisibilityPanelProps = {
  graph: TopologyGraph | null;
  visibility: VisibilityState;
  groupingMode: TopologyGroupingMode;
  onChange: (key: VisibilityKey, value: boolean) => void;
  onGroupingModeChange: (mode: TopologyGroupingMode) => void;
};

type VisibilityOption = {
  key: VisibilityKey;
  label: string;
  description: string;
  resourceType?: ResourceType;
};

const nodeOptions: VisibilityOption[] = [
  { key: "zones", label: "Availability zones", description: "Show AZ lanes inside VPCs", resourceType: "availability-zone" },
  { key: "subnets", label: "Subnets", description: "Show public and private subnet blocks", resourceType: "subnet" },
  { key: "gateways", label: "Gateways", description: "Show NAT, IGW, VPN and customer gateways", resourceType: "internet-gateway" },
  { key: "routeTables", label: "Route tables", description: "Show route table resources", resourceType: "route-table" },
  { key: "workloads", label: "Applications", description: "Show Kubernetes workloads inside EKS", resourceType: "k8s-workload" },
  { key: "interfaces", label: "Compute details", description: "Show ENIs, node groups and Kubernetes nodes", resourceType: "network-interface-group" },
  { key: "security", label: "Security groups", description: "Show security group summaries", resourceType: "security-group-set" }
];

const edgeOptions: VisibilityOption[] = [
  { key: "appEdges", label: "App links", description: "Show application placement links", resourceType: "k8s-workload" },
  { key: "routeEdges", label: "Route lines", description: "Show inferred route direction", resourceType: "route-table" },
  { key: "attachmentEdges", label: "Attachment lines", description: "Show AWS attachment relationships", resourceType: "vpn-connection" }
];

export function VisibilityPanel({ graph, visibility, groupingMode, onChange, onGroupingModeChange }: VisibilityPanelProps) {
  return (
    <aside className="visibility-panel">
      <div className="visibility-header">
        <Eye size={16} aria-hidden="true" />
        <div>
          <h2>View</h2>
          <p>{graph ? `${graph.nodes.length} resources discovered` : "Refresh to load topology"}</p>
        </div>
      </div>
      <label className="view-mode-control">
        <span>App density</span>
        <Select
          aria-label="App density"
          value={groupingMode}
          onChange={(event) => onGroupingModeChange(event.target.value as TopologyGroupingMode)}
        >
          <option value="grouped">Grouped</option>
          <option value="expanded">Expanded</option>
        </Select>
      </label>
      <VisibilityGroup title="Resources" options={nodeOptions} visibility={visibility} onChange={onChange} />
      <VisibilityGroup title="Lines" options={edgeOptions} visibility={visibility} onChange={onChange} />
      <div className="view-note">
        <Network size={15} aria-hidden="true" />
        <span>Grouped mode keeps busy EKS namespaces collapsed until detail is needed.</span>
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
  options: VisibilityOption[];
  visibility: VisibilityState;
  onChange: (key: VisibilityKey, value: boolean) => void;
}) {
  return (
    <section className="visibility-group">
      <h3>{title}</h3>
      {options.map((option) => (
        <VisibilityOptionRow key={option.key} option={option} checked={visibility[option.key]} onChange={onChange} />
      ))}
    </section>
  );
}

function VisibilityOptionRow({
  option,
  checked,
  onChange
}: {
  option: VisibilityOption;
  checked: boolean;
  onChange: (key: VisibilityKey, value: boolean) => void;
}) {
  const visual = option.resourceType ? getResourceVisual(option.resourceType) : null;
  const Icon = visual?.Icon;

  return (
    <label className="visibility-option">
      <Checkbox checked={checked} onChange={(event) => onChange(option.key, event.target.checked)} />
      {option.resourceType && visual && Icon ? (
        <span
          className="resource-symbol visibility-symbol"
          data-testid={`resource-symbol-${option.key}`}
          data-resource-type={option.resourceType}
          style={resourceVisualStyle(option.resourceType)}
          title={visual.label}
        >
          <Icon size={15} aria-hidden="true" />
        </span>
      ) : null}
      <span>
        <strong>{option.label}</strong>
        <small>{option.description}</small>
      </span>
    </label>
  );
}
