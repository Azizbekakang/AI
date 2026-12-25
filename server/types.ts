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

export interface User {
  id: string;
  uniqueCode: string; // e.g. EDU-849201
  email: string;
  username: string;
  fullName: string;
  passwordHash: string;
  role: UserRole;
  requestedRole?: 'MENTOR' | 'TEACHER' | 'COURSE_CREATOR' | null;
  roleApprovalStatus?: 'pending' | 'approved' | 'rejected' | null;
  isSuspended: boolean;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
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
  lastActiveDate: string;
  dailyGoalMinutes: number;
  completedMinutesToday: number;
  showInLeaderboard: boolean;
  isPremium: boolean;
  premiumPlanCode?: 'free' | 'plus' | 'pro';
  premiumDailyAiLimit?: number;
  premiumUntil: string | null;
  aiRequestsToday: number;
  aiQuotaDate: string;
  favoriteSubjects: string[];
}

export interface RefreshToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  revokedAt: string | null;
  replacedByHash: string | null;
  createdAt: string;
  userAgent?: string;
}

export interface Category {
  id: string;
  slug: string;
  nameUz: string;
  nameEn: string;
  nameRu: string;
  kind: 'course' | 'book' | 'competition';
}

export interface CourseModule {
  id: string;
  courseId: string;
  titleUz: string;
  titleEn: string;
  titleRu: string;
  orderIndex: number;
}

export interface Lesson {
  id: string;
  courseId: string;
  moduleId: string;
  titleUz: string;
  titleEn: string;
  titleRu: string;
  type: 'video' | 'text' | 'pdf';
  content: string;
  videoUrl?: string;
  pdfUrl?: string;
  durationMinutes: number;
  orderIndex: number;
  isFreePreview: boolean;
  xpReward: number;
}

export interface Course {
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
  isPublished: boolean;
  ratingAvg: number;
  ratingCount: number;
  enrolledCount: number;
  language: Language;
  createdAt: string;
  updatedAt: string;
}

export interface CourseEnrollment {
  id: string;
  userId: string;
  courseId: string;
  progressPercent: number;
  completedLessonIds: string[];
  bookmarked: boolean;
  enrolledAt: string;
  completedAt: string | null;
}

export interface Review {
  id: string;
  courseId: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface Certificate {
  id: string;
  code: string;
  userId: string;
  userName: string;
  title: string;
  kind: 'course' | 'competition';
  refId: string;
  rankLabel?: string;
  scoreText?: string;
  issuerName?: string;
  issuedAt: string;
}

export interface QuizOption {
  id: string;
  text: string;
  isCorrect: boolean;
}

export interface QuizQuestion {
  id: string;
  type: 'multiple_choice' | 'true_false' | 'short_answer';
  prompt: string;
  options: QuizOption[];
  correctAnswer: string;
  explanation: string;
  points: number;
}

export interface Quiz {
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
  creatorId: string;
  questions: QuizQuestion[];
  createdAt: string;
}

export interface QuizAnswer {
  questionId: string;
  answer: string;
  isCorrect: boolean;
  pointsEarned: number;
}

export interface QuizAttempt {
  id: string;
  quizId: string;
  quizTitle: string;
  subject: string;
  userId: string;
  answers: QuizAnswer[];
  scorePercent: number;
  earnedPoints: number;
  totalPoints: number;
  durationSeconds: number;
  xpAwarded: number;
  submittedAt: string;
}

export interface Book {
  id: string;
  titleUz: string;
  titleEn: string;
  titleRu: string;
  author: string;
  categorySlug: string;
  description: string;
  pages: number;
  grade: string;
  language: Language;
  coverTone: string;
  pdfDataUrl?: string;
  pdfFilePath?: string;
  sampleContent: string[];
  allowDownload: boolean;
  isPremium: boolean;
  uploadedBy: string;
  createdAt: string;
}

export interface BookProgress {
  id: string;
  userId: string;
  bookId: string;
  currentPage: number;
  bookmarked: boolean;
  lastOpenedAt: string;
}

export interface VideoLesson {
  id: string;
  titleUz: string;
  titleEn: string;
  titleRu: string;
  subject: string;
  playlistName: string;
  teacherName: string;
  durationMinutes: number;
  thumbnailUrl: string;
  embedUrl: string;
  description: string;
  isPremium: boolean;
  uploadedBy?: string;
  views: number;
  createdAt: string;
}

export interface VideoProgress {
  id: string;
  userId: string;
  videoId: string;
  watchedSeconds: number;
  completed: boolean;
  updatedAt: string;
}

export interface MentorProfile {
  id: string;
  userId: string;
  mentorCode: string;
  fullName: string;
  title: string;
  subjects: string[];
  bio: string;
  languages: Language[];
  availability: 'available' | 'busy' | 'offline';
  experienceYears: number;
  rating: number;
  sessionsCompleted: number;
}

export interface MentorRequest {
  id: string;
  studentId: string;
  studentName: string;
  mentorUserId: string;
  mentorName: string;
  subject: string;
  message: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
}

export interface ChatRoom {
  id: string;
  participantIds: string[];
  subject: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  text: string;
  attachmentName?: string;
  attachmentMime?: string;
  readBy: string[];
  createdAt: string;
}

export interface AIConversation {
  id: string;
  userId: string;
  title: string;
  subject: string;
  mode: AILearningMode;
  language: Language;
  grade: string;
  explanationDepth: 'concise' | 'balanced' | 'deep';
  createdAt: string;
  updatedAt: string;
}

export interface AIMessage {
  id: string;
  conversationId: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  attachmentName?: string;
  attachmentType?: string;
  tokensUsed?: number;
  latencyMs?: number;
  model?: string;
  createdAt: string;
}

export interface CompetitionProblem {
  id: string;
  label: string; // 'A', 'B', 'C', 'D', 'E'...
  title: string;
  statement: string;
  inputFormat?: string;
  outputFormat?: string;
  examples?: { input: string; output: string }[];
  points: number;
  timeLimit?: string;
  difficulty?: 'easy' | 'medium' | 'hard' | 'olympiad';
}

export interface Competition {
  id: string;
  titleUz: string;
  titleEn: string;
  titleRu: string;
  categorySlug: string;
  description: string;
  rules: string;
  prizeText: string;
  difficulty: 'regional' | 'national' | 'international';
  startsAt: string;
  endsAt: string;
  maxParticipants: number;
  registeredCount: number;
  status: 'upcoming' | 'live' | 'finished';
  visibility?: 'public' | 'private';
  allowedUserIds?: string[];
  minLeaderboardRank?: number | null;
  problems?: CompetitionProblem[];
  sampleProblem: string;
  createdAt: string;
}

export interface CompetitionRegistration {
  id: string;
  competitionId: string;
  userId: string;
  userName: string;
  submissionText: string;
  problemSubmissions?: Record<
    string,
    {
      answer: string;
      submittedAt: string;
      score?: number | null;
      feedback?: string;
    }
  >;
  score: number | null;
  rank: number | null;
  certificateId?: string | null;
  submittedAt: string | null;
  registeredAt: string;
}

export interface Achievement {
  id: string;
  code: string;
  titleUz: string;
  titleEn: string;
  titleRu: string;
  descriptionUz: string;
  descriptionEn: string;
  descriptionRu: string;
  xpReward: number;
  requirementType: 'xp' | 'streak' | 'lessons' | 'quizzes' | 'ai_chats' | 'competitions';
  requirementValue: number;
}

export interface UserAchievement {
  id: string;
  userId: string;
  achievementId: string;
  unlockedAt: string;
}

export interface Challenge {
  id: string;
  titleUz: string;
  titleEn: string;
  titleRu: string;
  kind: 'daily' | 'weekly';
  xpReward: number;
  targetAction: 'quiz' | 'lesson' | 'ai_chat' | 'book';
  targetCount: number;
}

export interface ChallengeClaim {
  id: string;
  userId: string;
  challengeId: string;
  periodKey: string;
  claimedAt: string;
}

export interface XPTransaction {
  id: string;
  userId: string;
  amount: number;
  reason: string;
  refType: string;
  refId: string;
  createdAt: string;
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  body: string;
  kind: 'system' | 'course' | 'quiz' | 'mentor' | 'achievement' | 'competition' | 'subscription';
  isRead: boolean;
  linkView?: string;
  createdAt: string;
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

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  userName: string;
  itemType: 'course' | 'subscription';
  itemId: string;
  itemTitle: string;
  amountUzs: number;
  platformCommissionUzs: number;
  provider: 'card_transfer' | 'click' | 'payme' | 'uzum';
  senderInfo?: string;
  transferRef?: string;
  receiptName?: string;
  receiptMime?: string;
  receiptDataUrl?: string;
  status: 'pending_verification' | 'verified' | 'refunded' | 'cancelled';
  createdAt: string;
  updatedAt: string;
}

export interface AIUsageLog {
  id: string;
  userId: string;
  endpoint: string;
  model: string;
  inputTokensEst: number;
  outputTokensEst: number;
  estimatedCostUsd: number;
  latencyMs: number;
  status: 'success' | 'error' | 'rate_limited';
  errorMessage?: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  audience: 'all' | 'students' | 'teachers' | 'mentors';
  category?: 'announcement' | 'platform' | 'olympiad' | 'tip' | 'release';
  isPinned?: boolean;
  ctaLabel?: string;
  ctaView?: string;
  likes?: string[];
  views?: number;
  createdBy: string;
  createdAt: string;
}

export interface ReportedContent {
  id: string;
  reporterId: string;
  reporterName: string;
  targetType: 'course' | 'review' | 'message' | 'quiz';
  targetId: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface DailyStudyPlan {
  id: string;
  userId: string;
  dateKey: string;
  subjectFocus: string;
  summary: string;
  tasks: {
    id: string;
    title: string;
    subject: string;
    durationMinutes: number;
    completed: boolean;
  }[];
  createdAt: string;
}

export interface ManualPaymentCard {
  enabled: boolean;
  cardNumber: string;
  cardExpiry: string;
  cardHolder: string;
  bankName: string;
  instructionsUz: string;
  instructionsEn: string;
  instructionsRu: string;
}

export interface PlatformSettings {
  id: 'default';
  platformName: string;
  primaryAiModel: string;
  allowedAiModels: string[];
  aiEnabled: boolean;
  aiSystemPromptOverride: string;
  freeDailyAiLimit: number;
  premiumDailyAiLimit: number;
  maxRequestSizeKb: number;
  marketplaceCommissionPercent: number;
  manualPaymentCard: ManualPaymentCard;
  subscriptionPlans: SubscriptionPlan[];
  updatedAt: string;
}

export interface CodeAiHistoryItem {
  id: string;
  userId: string;
  language: 'python' | 'javascript' | 'typescript' | 'cpp' | 'sql' | 'sklearn' | 'html_css';
  mode: 'write' | 'debug' | 'explain' | 'optimize' | 'tests' | 'olympiad';
  prompt: string;
  codeInput: string;
  output: string;
  model: string;
  latencyMs: number;
  createdAt: string;
}

export interface DatabaseSchema {
  users: User[];
  profiles: UserProfile[];
  refreshTokens: RefreshToken[];
  categories: Category[];
  courses: Course[];
  courseModules: CourseModule[];
  lessons: Lesson[];
  enrollments: CourseEnrollment[];
  reviews: Review[];
  certificates: Certificate[];
  quizzes: Quiz[];
  quizAttempts: QuizAttempt[];
  books: Book[];
  bookProgress: BookProgress[];
  videos: VideoLesson[];
  videoProgress: VideoProgress[];
  mentorProfiles: MentorProfile[];
  mentorRequests: MentorRequest[];
  chats: ChatRoom[];
  chatMessages: ChatMessage[];
  aiConversations: AIConversation[];
  aiMessages: AIMessage[];
  competitions: Competition[];
  competitionRegistrations: CompetitionRegistration[];
  achievements: Achievement[];
  userAchievements: UserAchievement[];
  challenges: Challenge[];
  challengeClaims: ChallengeClaim[];
  xpTransactions: XPTransaction[];
  notifications: Notification[];
  orders: Order[];
  aiUsageLogs: AIUsageLog[];
  auditLogs: AuditLog[];
  announcements: Announcement[];
  reportedContent: ReportedContent[];
  dailyStudyPlans: DailyStudyPlan[];
  codeAiHistory: CodeAiHistoryItem[];
  platformSettings: PlatformSettings;
}
