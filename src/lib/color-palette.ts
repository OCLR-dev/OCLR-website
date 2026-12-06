/**
 * Gameplay colour groups used by match grades. Each entry is a two-stop
 * gradient pair from the osu! colour definitions and local bands.
 */
export const colorArray = {
  // 更加有氛围感的橘黄色
  amber: ["#EC6841", "#FF9800"],

  // 亮黄色
  light_yellow: ["#FFC86B", "#FFFF00"],

  // 普通的绿色
  green: ["#31B16C", "#12B4B1"],

  // 海蓝
  blue: ["#7776FF", "#4FACFE"],

  // 紫色
  purple: ["#9922EE", "#F772D1"], //#C872F2

  // 红色，正红色
  red: ["#D32F2F", "#FD5392"],

  deep_gray: ["#666", "#999"],
  gray: ["#999", "#ccc"],
  white: ["#ccc", "#fafafa"],
} as const;

export type ColorGroup = readonly string[];
