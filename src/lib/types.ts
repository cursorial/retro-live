export interface Session {
  id: string;
  title: string;
  current_section: number;
  paused: boolean;
  presenter_name: string;
  created_at: string;
}

export interface Section {
  id: string;
  session_id: string;
  idx: number;
  title: string;
  html: string;
  prompts: Prompt[];
  created_at: string;
}

export interface Prompt {
  question: string;
  context: string;
}

export interface Comment {
  id: string;
  session_id: string;
  section_index: number;
  author: string;
  author_id: string;
  text: string;
  highlighted_text: string | null;
  created_at: string;
}

export interface Response {
  id: string;
  session_id: string;
  section_index: number;
  prompt_index: number;
  author: string;
  author_id: string;
  text: string;
  created_at: string;
}

export interface Participant {
  name: string;
  role: "presenter" | "participant";
  id: string;
  online_at: string;
}

export type BroadcastPayload =
  | { type: "navigate"; section: number }
  | { type: "pause"; paused: boolean }
  | { type: "typing"; author: string; authorId: string }
  | { type: "comment_added"; comment: Comment }
  | { type: "response_added"; response: Response };
