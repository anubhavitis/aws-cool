import { useEffect, useMemo, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  ViewportPortal,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AlertTriangle,
  CheckCircle2,
  Maximize2,
  Minus,
  MoreVertical,
  Plus
} from "lucide-react";
import { layoutFlowGraph, type FlowLayoutGraph } from "../domain/flowLayout";
import type { TopologyGraph, TopologyNode } from "../domain/topology";
import { cn } from "../lib/cn";
import { getResourceVisual, resourceVisualStyle } from "./resourceVisuals";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";

type TopologyCanvasProps = {
  graph: TopologyGraph | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
};

type FlowNodeData = {
  topologyNode: TopologyNode;
  selected: boolean;
};

const nodeTypes = {
  topology: TopologyFlowNode
};

export function TopologyCanvas(props: TopologyCanvasProps) {
  return (
    <main className="canvas-viewport">
      <ReactFlowProvider>
        <TopologyFlow {...props} />
      </ReactFlowProvider>
    </main>
  );
}

function TopologyFlow({ graph, selectedId, onSelect }: TopologyCanvasProps) {
  const [layout, setLayout] = useState<FlowLayoutGraph | null>(null);
  const { fitView } = useReactFlow();

  useEffect(() => {
    let active = true;
    if (!graph) {
      setLayout(null);
      return () => {
        active = false;
      };
    }

    layoutFlowGraph(graph).then((nextLayout) => {
      if (!active) return;
      setLayout(nextLayout);
      window.requestAnimationFrame(() => {
          fitView({ padding: 0.16, duration: 520 });
      });
    });

    return () => {
      active = false;
    };
  }, [fitView, graph]);

  const flowNodes = useMemo<Node<FlowNodeData>[]>(() => {
    if (!layout) return [];
    return layout.nodes.map((layoutNode) => ({
      id: layoutNode.id,
      type: "topology",
      position: { x: layoutNode.x, y: layoutNode.y },
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
      width: layoutNode.width,
      height: layoutNode.height,
      style: {
        width: layoutNode.width,
        height: layoutNode.height
      },
      data: {
        topologyNode: layoutNode.node,
        selected: selectedId === layoutNode.id
      },
      draggable: false,
      selectable: true
    }));
  }, [layout, selectedId]);

  const flowEdges = useMemo<Edge[]>(() => {
    if (!layout || !graph) return [];
    const edgeById = new Map(graph.edges.map((edge) => [edge.id, edge]));
    return layout.edges.map((edge) => {
      const topologyEdge = edgeById.get(edge.id);
      const color = colorForEdge(topologyEdge?.kind);
      const marker = {
        type: MarkerType.ArrowClosed,
        width: 16,
        height: 16,
        color
      };
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: "smoothstep",
        animated: true,
        label: topologyEdge?.label,
        className: cn("flow-edge", topologyEdge && `flow-edge-${topologyEdge.kind}`, selectedId === edge.id && "selected-flow-edge"),
        markerStart: topologyEdge?.direction === "bidirectional" ? marker : undefined,
        markerEnd: marker,
        interactionWidth: 18,
        data: topologyEdge
      };
    });
  }, [graph, layout, selectedId]);

  if (!graph) {
    return <div className="empty-canvas">No topology loaded</div>;
  }

  return (
    <ReactFlow
      nodes={flowNodes}
      edges={[]}
      nodeTypes={nodeTypes}
      minZoom={0.08}
      maxZoom={1.35}
      fitView
      fitViewOptions={{ padding: 0.16, duration: 520 }}
      colorMode="dark"
      nodesDraggable={false}
      elementsSelectable
      panOnDrag
      panOnScroll
      zoomOnScroll
      zoomOnDoubleClick={false}
      proOptions={{ hideAttribution: true }}
      onNodeClick={(_, node) => onSelect(node.id)}
    >
      <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
      {layout ? <CustomLinkLayer edges={flowEdges} layout={layout} selectedId={selectedId} onSelect={onSelect} /> : null}
      <SmoothControls />
    </ReactFlow>
  );
}

function colorForEdge(kind?: string) {
  if (kind === "route") return "#e0a15f";
  if (kind === "app") return "#40b65a";
  if (kind === "attachment") return "#73c7d8";
  return "#60d6c7";
}

function CustomLinkLayer({
  edges,
  layout,
  selectedId,
  onSelect
}: {
  edges: Edge[];
  layout: FlowLayoutGraph;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const nodesById = new Map(layout.nodes.map((node) => [node.id, node]));

  return (
    <ViewportPortal>
      <svg className="topology-link-layer" aria-hidden="true">
        <defs>
          <marker id="arrow-default" markerWidth="10" markerHeight="10" refX="9" refY="5" orient="auto" markerUnits="strokeWidth">
            <path d="M 0 0 L 10 5 L 0 10 z" />
          </marker>
          <marker id="arrow-route" markerWidth="10" markerHeight="10" refX="9" refY="5" orient="auto" markerUnits="strokeWidth">
            <path d="M 0 0 L 10 5 L 0 10 z" />
          </marker>
          <marker id="arrow-app" markerWidth="10" markerHeight="10" refX="9" refY="5" orient="auto" markerUnits="strokeWidth">
            <path d="M 0 0 L 10 5 L 0 10 z" />
          </marker>
          <marker id="arrow-attachment" markerWidth="10" markerHeight="10" refX="9" refY="5" orient="auto" markerUnits="strokeWidth">
            <path d="M 0 0 L 10 5 L 0 10 z" />
          </marker>
        </defs>
        {edges.map((edge) => {
          const source = nodesById.get(edge.source);
          const target = nodesById.get(edge.target);
          const topologyEdge = edge.data as { kind?: string; direction?: string } | undefined;
          const kind = topologyEdge?.kind ?? "default";
          if (!source || !target) return null;

          const markerId = kind === "route" || kind === "app" || kind === "attachment" ? kind : "default";
          const path = linkPath(source, target);

          return (
            <path
              key={edge.id}
              className={cn("topology-link-path", `topology-link-${kind}`, selectedId === edge.id && "selected-topology-link")}
              d={path}
              markerEnd={`url(#arrow-${markerId})`}
              markerStart={topologyEdge?.direction === "bidirectional" ? `url(#arrow-${markerId})` : undefined}
              onClick={topologyEdge ? () => onSelect(edge.id) : undefined}
            />
          );
        })}
      </svg>
    </ViewportPortal>
  );
}

function linkPath(source: FlowLayoutGraph["nodes"][number], target: FlowLayoutGraph["nodes"][number]) {
  const sx = source.x + source.width;
  const sy = source.y + source.height / 2;
  const tx = target.x;
  const ty = target.y + target.height / 2;
  const gap = tx - sx;
  const midX = sx + Math.max(54, gap / 2);

  return `M ${sx} ${sy} H ${midX} V ${ty} H ${tx}`;
}

function SmoothControls() {
  const { fitView, zoomIn, zoomOut } = useReactFlow();

  return (
    <div className="flow-controls">
      <Button variant="ghost" aria-label="Zoom in" onClick={() => zoomIn({ duration: 480 })}>
        <Plus size={15} aria-hidden="true" />
      </Button>
      <Button variant="ghost" aria-label="Zoom out" onClick={() => zoomOut({ duration: 480 })}>
        <Minus size={15} aria-hidden="true" />
      </Button>
      <Button variant="ghost" aria-label="Fit view" onClick={() => fitView({ padding: 0.16, duration: 680 })}>
        <Maximize2 size={15} aria-hidden="true" />
      </Button>
    </div>
  );
}

function TopologyFlowNode({ data, width, height }: NodeProps<Node<FlowNodeData>>) {
  const node = data.topologyNode;
  const selected = data.selected;
  const visual = getResourceVisual(node.type);
  const Icon = visual.Icon;
  const healthy = isHealthyStatus(node.status);

  return (
    <div
      className={cn("topology-node", `node-${node.type}`, selected && "selected-node")}
      style={{
        width,
        height,
        ...resourceVisualStyle(node.type)
      }}
    >
      <Handle type="target" position={Position.Left} className="node-handle" />
      <span className="node-icon" aria-hidden="true">
        <Icon size={19} />
      </span>
      <span className="node-main">
        <span className="node-title">{node.label}</span>
        {node.description ? <span className="node-description">{node.description}</span> : null}
        <span className="node-badges">
          {node.badges.slice(0, 2).map((badge) => (
            <Badge key={badge}>{badge}</Badge>
          ))}
        </span>
      </span>
      <span className="node-actions" aria-hidden="true">
        {node.status ? (
          <span className={healthy ? "node-health node-health-ok" : "node-health node-health-warn"}>
            {healthy ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          </span>
        ) : null}
        <MoreVertical size={16} />
      </span>
      <Handle type="source" position={Position.Right} className="node-handle" />
    </div>
  );
}

function isHealthyStatus(status?: string) {
  if (!status) return false;
  return ["available", "active", "ready", "healthy"].includes(status.toLowerCase());
}
