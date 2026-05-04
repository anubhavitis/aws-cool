import { AlertTriangle, GitBranch, X } from "lucide-react";
import type { TopologyEdge, TopologyGraph, TopologyNode } from "../domain/topology";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";

type ResourceDetailsProps = {
  graph: TopologyGraph | null;
  selectedId: string | null;
  onClose: () => void;
};

export function ResourceDetails({ graph, selectedId, onClose }: ResourceDetailsProps) {
  const node = graph?.nodes.find((candidate) => candidate.id === selectedId);
  const edge = graph?.edges.find((candidate) => candidate.id === selectedId);
  const selected = node ?? edge;

  if (!selected) {
    return null;
  }

  return (
    <aside className="details-panel">
      <div className="details-header">
        <div>
          <div className="details-kicker">{node ? node.type : "traffic path"}</div>
          <h2>{node ? node.label : edge?.label}</h2>
        </div>
        <Button variant="ghost" aria-label="Close details" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </Button>
      </div>
      {node ? <NodeDetails node={node} /> : edge ? <EdgeDetails edge={edge} /> : null}
      {graph?.warnings.filter((warning) => warning.resourceId === selectedId).map((warning) => (
        <div key={warning.id} className="warning-row">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{warning.message}</span>
        </div>
      ))}
    </aside>
  );
}

function NodeDetails({ node }: { node: TopologyNode }) {
  return (
    <>
      <div className="badge-row">
        {node.badges.map((badge) => (
          <Badge key={badge}>{badge}</Badge>
        ))}
      </div>
      {node.description ? <p className="details-description">{node.description}</p> : null}
      {node.details.map((section) => (
        <div key={section.title} className="detail-section">
          <h3>{section.title}</h3>
          <dl>
            {section.items.map((item) => (
              <div key={item.label} className="detail-row">
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </>
  );
}

function EdgeDetails({ edge }: { edge: TopologyEdge }) {
  return (
    <div className="detail-section">
      <div className="edge-detail-icon">
        <GitBranch size={16} aria-hidden="true" />
        <span>{edge.confidence}</span>
      </div>
      <dl>
        <div className="detail-row">
          <dt>Source</dt>
          <dd>{edge.source}</dd>
        </div>
        <div className="detail-row">
          <dt>Target</dt>
          <dd>{edge.target}</dd>
        </div>
        <div className="detail-row">
          <dt>Direction</dt>
          <dd>{edge.direction}</dd>
        </div>
        <div className="detail-row">
          <dt>Why</dt>
          <dd>{edge.explanation}</dd>
        </div>
      </dl>
    </div>
  );
}
