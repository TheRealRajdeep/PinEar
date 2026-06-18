import {
  uniqueNamesGenerator,
  adjectives,
  animals,
} from "unique-names-generator";
import { prisma } from "./prisma";

export async function generateUniqueUsername(): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const name = uniqueNamesGenerator({
      dictionaries: [adjectives, animals],
      separator: "",
      style: "capital",
    });
    const suffix = Math.floor(1000 + Math.random() * 9000);
    const username = `${name}${suffix}`;

    const exists = await prisma.user.findUnique({
      where: { username },
      select: { id: true },
    });

    if (!exists) return username;
  }

  const fallback = `User${Date.now().toString(36)}`;
  return fallback;
}
