import { generateText } from "ai";
import { perplexity } from "@ai-sdk/perplexity";
import { xai } from "@ai-sdk/xai";
import { openai } from "@ai-sdk/openai";
import { google } from "@ai-sdk/google";
import { anthropic } from "@ai-sdk/anthropic";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_RESEARCH_URL!,
  process.env.NEXT_PUBLIC_RESEARCH_ANON_KEY!,
);

type LLMResponse = {
  query: string;
  language: string;
  model: "sonar" | "claude-sonnet-4" | "gpt-5" | "grok-4" | "gemini-2.5-flash";
  provider: "perplexity" | "anthropic" | "openai" | "xai" | "google";
  response_text: string;
  // This is not exported from the LLM provider, so we need to type it as any, in supbase we can use jsonb and shource is [{},{}, ...]
  sources: any;
  token_count: number;
  input_tokens: number;
  output_tokens: number;
  response: string;
  category: string;
};

async function saveResult(result: LLMResponse) {
  const { data: llmResponse, error: insertError } = await supabase
    .from("research_results")
    .insert({
      query: result.query,
      language: result.language,
      model: result.model,
      provider: result.provider,
      response_text: result.response,
      sources: result.sources,
      input_tokens: result.input_tokens,
      output_tokens: result.output_tokens,
      categories: result.category,
    })
    .select()
    .single();

  if (insertError) {
    console.log(`Failed to insert LLM response: ${insertError.message}`);
    return null;
  }

  return llmResponse;
}

/**
 * Generate a result for a given prompt, language, and category and save it to the database "research_results"
 * @param prompt - The prompt to generate a result for
 * @param language - The language of the prompt
 * @param category - The category of the prompt
 * @returns boolean - true if the result is saved to the database
 */
export async function generateResult({
  prompt,
  language,
  category,
}: {
  prompt: string;
  language: string;
  category: string;
}) {
  const results = await Promise.all([
    generateTextForPerplexity(prompt, language),
    generateTextForAnthropic(prompt, language),
    generateTextForOpenAI(prompt, language),
    generateTextForXai(prompt, language),
    generateTextForGoogle(prompt, language),
  ]);

  await Promise.all(
    results
      .filter((res) => res !== null)
      .map(async (res) => {
        await saveResult({
          input_tokens: res.input_tokens,
          output_tokens: res.output_tokens,
          query: res.query,
          language: res.language,
          model: res.model as
            | "sonar"
            | "claude-sonnet-4"
            | "gpt-5"
            | "grok-4"
            | "gemini-2.5-flash",
          provider: res.provider as
            | "perplexity"
            | "anthropic"
            | "openai"
            | "xai"
            | "google",
          response_text: res.response,
          sources: res.sources,
          token_count: res.input_tokens + res.output_tokens,
          response: res.response,
          category: category,
        });
      }),
  );

  return true;
}

export async function generateTextForPerplexity(
  prompt: string,
  language: string,
) {
  try {
    const result = await generateText({
      model: perplexity("sonar"),
      prompt: prompt,
    });

    return {
      query: prompt,
      language: language,
      response: result.text,
      sources: result.sources,
      input_tokens: result.usage?.inputTokens || 0,
      output_tokens: result.usage?.outputTokens || 0,
      tool_results: result.toolResults,
      model: "sonar",
      provider: "perplexity",
    };
  } catch (error) {
    console.error("Error generating text for perplexity", error);
    return null;
  }
}

export async function generateTextForAnthropic(
  prompt: string,
  language: string,
) {
  try {
    const webSearchTool = anthropic.tools.webSearch_20250305({
      maxUses: 3,
    });
    const result = await generateText({
      model: anthropic("claude-sonnet-4-20250514"),
      prompt: prompt,
      tools: {
        web_search: webSearchTool,
      },
    });

    return {
      query: prompt,
      language: language,
      response: result.text,
      sources: result.sources,
      input_tokens: result.usage?.inputTokens || 0,
      output_tokens: result.usage?.outputTokens || 0,
      tool_results: result.toolResults,
      model: "claude-sonnet-4",
      provider: "anthropic",
    };
  } catch (error) {
    console.error("Error generating text for anthropic", error);
    return null;
  }
}

export async function generateTextForOpenAI(prompt: string, language: string) {
  try {
    const result = await generateText({
      model: openai("gpt-4o"),
      prompt: prompt,
      tools: {
        web_search_preview: openai.tools.webSearchPreview({}) as any,
      },
    });

    return {
      query: prompt,
      language: language,
      response: result.text,
      sources: result.sources,
      input_tokens: result.usage?.inputTokens || 0,
      output_tokens: result.usage?.outputTokens || 0,
      tool_results: result.toolResults,
      model: "gpt-5",
      provider: "openai",
    };
  } catch (error) {
    console.error("Error generating text for openai", error);
    return null;
  }
}

export async function generateTextForXai(prompt: string, language: string) {
  try {
    const { text, sources, toolResults, usage } = await generateText({
      model: xai("grok-4-latest"),
      prompt: prompt,
      providerOptions: {
        xai: {
          searchParameters: {
            mode: "on",
            returnCitations: true,
            maxSearchResults: 15,
            sources: [
              {
                type: "web",
                allowedWebsites: ["reddit.com", "google.com"],
              },
            ],
          },
        },
      },
    });

    const res = {
      query: prompt,
      language: language,
      response: text,
      sources: sources,
      input_tokens: usage?.inputTokens || 0,
      output_tokens: usage?.outputTokens || 0,
      tool_results: toolResults,
      model: "grok-4",
      provider: "xai",
    };
    return res;
  } catch (error) {
    console.error("Error generating text for xai", error);
    return null;
  }
}

export async function generateTextForGoogle(prompt: string, language: string) {
  try {
    const result = await generateText({
      model: google("gemini-2.5-flash"),
      prompt: prompt,
      tools: {
        google_search: google.tools.googleSearch({}),
      },
    });
    return {
      query: prompt,
      language: language,
      response: result.text,
      sources: result.sources,
      input_tokens: result.usage?.inputTokens || 0,
      output_tokens: result.usage?.outputTokens || 0,
      tool_results: result.toolResults,
      model: "gemini-2.5-flash",
      provider: "google",
    };
  } catch (error) {
    console.error("Error generating text for google", error);
    return null;
  }
}
