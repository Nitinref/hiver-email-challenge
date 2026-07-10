import Anthropic from "@anthropic-ai/sdk";
import fs from "fs";

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

const prompt = `YOUR DATASET PROMPT HERE`;

const response = await anthropic.messages.create({
  model: "claude-sonnet-4",
  max_tokens: 8000,
  temperature: 0.8,
  messages: [
    {
      role: "user",
      content: prompt,
    },
  ],
});

const text = response.content[0].text;

fs.writeFileSync("./data/dataset.json", text);

console.log("Dataset Saved!");