import { createContext, useContext } from "react";

/**
 * One chart style for the whole app, chosen in Settings. Each chart shape reads its own part:
 * pies in PieRing.jsx, lines, bands and bars in SeriesShape.jsx, HTML bars and heatmaps in styles.css ([data-chart]).
 */
export const CHART_STYLES = [
  { id: "classic", name: "Classic" },
  { id: "thin", name: "Thin" },
  { id: "bold", name: "Bold" },
  { id: "rounded", name: "Rounded" },
  { id: "pixel", name: "Pixel" },
];
export const ChartStyleContext = createContext("classic");
export const useChartStyle = () => useContext(ChartStyleContext);
