/** Icon path or emoji for each category. Used in admin and POS. */
export function getCategoryIcon(categoryLabel: string): string {
  const c = (categoryLabel || "").toLowerCase();
  if (c === "blizzerd") return "/ice.svg";
  if (c === "shakes") return "/shakes.svg";
  if (c === "cups") return "/cup.svg";
  if (c === "sundaes") return "/sundaes.svg";
  if (c === "cones") return "/cones.svg";
  if (c === "delights") return "/cake.svg";
  if (c === "beverages") return "/coffee.svg";
  if (c === "fries") return "https://i.etsystatic.com/40841593/r/il/157e5a/4687156264/il_fullxfull.4687156264_4e7i.jpg";
  if (c === "sodas") return "https://tse3.mm.bing.net/th/id/OIP.nUrGHh0Am1s_ZhquwfWv0QHaF7?rs=1&pid=ImgDetMain&o=7&rm=3";
  if (c === "deliver") return "/cup.svg";
  return "/cup.svg";
}

export function getCategoryDisplayName(label: string): string {
  if (!label) return label;
  return label.charAt(0).toUpperCase() + label.slice(1).toLowerCase();
}
