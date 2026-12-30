// Original playable cast for Fortune Floes — a harbour town of entrepreneurial penguins.
// No resemblance to any existing mascot or franchise is intended; names, personalities and
// colour palettes are original to this project.

export interface CharacterDefinition {
  id: string;
  name: string;
  tagline: string;
  color: string;
}

export const CHARACTERS: CharacterDefinition[] = [
  { id: "pip", name: "Pip", tagline: "A cheerful rookie trader with big dreams and bigger mittens.", color: "#3b82f6" },
  { id: "dottie", name: "Dottie", tagline: "A sharp-eyed shopkeeper who never forgets a price.", color: "#f97316" },
  { id: "gustav", name: "Gustav", tagline: "A gruff old fisher-penguin who trusts his gut over the market.", color: "#10b981" },
  { id: "mira", name: "Mira", tagline: "A dapper socialite who collects tokens as eagerly as compliments.", color: "#a855f7" },
  { id: "finn", name: "Finn", tagline: "A speedy delivery penguin, always first across the ice.", color: "#ef4444" },
  { id: "hazel", name: "Hazel", tagline: "A careful planner who invests early and often.", color: "#eab308" },
];

export function characterById(id: string): CharacterDefinition | undefined {
  return CHARACTERS.find((c) => c.id === id);
}
