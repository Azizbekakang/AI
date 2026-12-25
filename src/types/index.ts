export type UserRole =
  | 'STUDENT'
  | 'MENTOR'
  | 'TEACHER'
  | 'COURSE_CREATOR'
  | 'MODERATOR'
  | 'ADMIN'
  | 'SUPER_ADMIN';

export type Language = 'uz' | 'en' | 'ru';

export type AILearningMode =
  | 'socratic'
  | 'quick'
  | 'detailed'
  | 'exam_prep'
  | 'math_solver'
  | 'code_tutor'
  | 'essay_review'
  | 'vocab_trainer'
  | 'mentor'
  | 'summarizer';

export interface AuthUser {
  id: string;
  uniqueCode: string;
  email: string;
  username: string;
  fullName: string;
  role: UserRole;
  requestedRole?: 'MENTOR' | 'TEACHER' | 'COURSE_CREATOR' | null;
  roleApprovalStatus?: 'pending' | 'approved' | 'rejected' | null;
  isSuspended: boolean;
  emailVerified: boolean;
  createdAt: string;
}

export interface UserProfile {
  userId: string;
  avatarUrl: string;
  grade: string;
  school: string;
  bio: string;
  interests: string[];
  language: Language;
  xp: number;
  level: number;
  streakDays: number;
  longestStreak: number;
  dailyGoalMinutes: number;
  completedMinutesToday: number;
  showInLeaderboard: boolean;
  isPremium: boolean;
  premiumPlanCode?: 'free' | 'plus' | 'pro';
  premiumDailyAiLimit?: number;
  premiumUntil: string | null;
  aiRequestsToday: number;
}

export interface CourseItem {
  id: string;
  slug: string;
  categorySlug: string;
  titleUz: string;
  titleEn: string;
  titleRu: string;
  descriptionUz: string;
  descriptionEn: string;
  descriptionRu: string;
  thumbnailUrl: string;
  instructorId: string;
  instructorName: string;
  instructorRole: string;
  level: 'beginner' | 'intermediate' | 'advanced';
  gradeRange: string;
  priceUzs: number;
  isPremium: boolean;
  ratingAvg: number;
  ratingCount: number;
  enrolledCount: number;
  lessonCount?: number;
  language: Language;
  enrollment?: {
    progressPercent: number;
    completedLessonIds: string[];
    bookmarked: boolean;
    completedAt: string | null;
  } | null;
}

export interface LessonItem {
  id: string;
  courseId: string;
  moduleId: string;
  titleUz: string;
  titleEn: string;
  titleRu: string;
  type: 'video' | 'text' | 'pdf';
  content: string;
  videoUrl?: string;
  durationMinutes: number;
  orderIndex: number;
  isFreePreview: boolean;
  isLocked?: boolean;
  xpReward: number;
}

export interface CourseModuleItem {
  id: string;
  courseId: string;
  titleUz: string;
  titleEn: string;
  titleRu: string;
  orderIndex: number;
}

export interface SubscriptionPlan {
  id: string;
  code: 'free' | 'plus' | 'pro';
  nameUz: string;
  nameEn: string;
  nameRu: string;
  priceMonthlyUzs: number;
  dailyAiLimit: number;
  allowPdfAnalysis: boolean;
  allowExamPrep: boolean;
  allowPremiumCourses: boolean;
  featuresUz: string[];
  featuresEn: string[];
  featuresRu: string[];
}

export interface QuizSummary {
  id: string;
  title: string;
  subject: string;
  topic: string;
  grade: string;
  difficulty: 'easy' | 'medium' | 'hard' | 'olympiad';
  timeLimitMinutes: number;
  language: Language;
  isAIGenerated: boolean;
  isPremium: boolean;
  questionCount: number;
  totalPoints: number;
  questions: Array<{
    id: string;
    type: 'multiple_choice' | 'true_false' | 'short_answer';
    prompt: string;
    options: Array<{ id: string; text: string }>;
    points: number;
  }>;
}

export interface AIConversation {
  id: string;
  title: string;
  subject: string;
  mode: AILearningMode;
  language: Language;
  grade: string;
  explanationDepth: 'concise' | 'balanced' | 'deep';
  updatedAt: string;
}

export interface AIMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  attachmentName?: string;
  attachmentType?: string;
  tokensUsed?: number;
  latencyMs?: number;
  model?: string;
  createdAt: string;
}

export interface CodeAiHistoryItem {
  id: string;
  userId: string;
  language: 'python' | 'javascript' | 'typescript' | 'cpp' | 'sql' | 'sklearn' | 'html_css';
  mode: 'write' | 'debug' | 'explain' | 'optimize' | 'tests' | 'olympiad';
  prompt: string;
  codeInput: string;
  output: string;
  latencyMs?: number;
  model?: string;
  createdAt: string;
}

