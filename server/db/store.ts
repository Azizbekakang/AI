import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSchema, Notification, UserProfile, XPTransaction } from '../types.ts';
import { createId, levelFromXp, todayDateKey } from '../utils/crypto.ts';
import { SEED_COURSE_MODULES, SEED_LESSONS } from './seedLessons.ts';
import { buildSeedBooks, buildSeedVideos } from './seedMedia.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'educore.json');

function createSeedDatabase(): DatabaseSchema {
  const now = new Date().toISOString();
  const plusDays = (days: number) => new Date(Date.now() + days * 86400000).toISOString();

  return {
    users: [],
    profiles: [],
    refreshTokens: [],
    categories: [
      { id: 'cat_math', slug: 'mathematics', nameUz: 'Matematika', nameEn: 'Mathematics', nameRu: 'Математика', kind: 'course' },
      { id: 'cat_physics', slug: 'physics', nameUz: 'Fizika', nameEn: 'Physics', nameRu: 'Физика', kind: 'course' },
      { id: 'cat_prog', slug: 'programming', nameUz: 'Dasturlash', nameEn: 'Programming', nameRu: 'Программирование', kind: 'course' },
      { id: 'cat_ai', slug: 'artificial-intelligence', nameUz: "Sun'iy intellekt", nameEn: 'Artificial Intelligence', nameRu: 'Искусственный интеллект', kind: 'course' },
      { id: 'cat_en', slug: 'english', nameUz: 'Ingliz tili', nameEn: 'English', nameRu: 'Английский язык', kind: 'course' },
      { id: 'cat_ko', slug: 'korean', nameUz: 'Koreys tili', nameEn: 'Korean', nameRu: 'Корейский язык', kind: 'course' },
      { id: 'cat_ru', slug: 'russian', nameUz: 'Rus tili', nameEn: 'Russian', nameRu: 'Русский язык', kind: 'course' },
      { id: 'cat_hist', slug: 'history', nameUz: 'Tarix', nameEn: 'History', nameRu: 'История', kind: 'course' },
      { id: 'cat_sci', slug: 'science', nameUz: 'Kimyo va Biologiya', nameEn: 'Science', nameRu: 'Естественные науки', kind: 'course' },
      { id: 'cat_exam', slug: 'exam-preparation', nameUz: 'Imtihon tayyorgarligi', nameEn: 'Exam Preparation', nameRu: 'Подготовка к экзаменам', kind: 'course' },
      { id: 'cat_b_math', slug: 'mathematics', nameUz: 'Matematika', nameEn: 'Mathematics', nameRu: 'Математика', kind: 'book' },
      { id: 'cat_b_phys', slug: 'physics', nameUz: 'Fizika', nameEn: 'Physics', nameRu: 'Физика', kind: 'book' },
      { id: 'cat_b_chem', slug: 'chemistry', nameUz: 'Kimyo', nameEn: 'Chemistry', nameRu: 'Химия', kind: 'book' },
      { id: 'cat_b_bio', slug: 'biology', nameUz: 'Biologiya', nameEn: 'Biology', nameRu: 'Биология', kind: 'book' },
      { id: 'cat_b_lit', slug: 'literature', nameUz: 'Adabiyot', nameEn: 'Literature', nameRu: 'Литература', kind: 'book' },
      { id: 'cat_b_prog', slug: 'programming', nameUz: 'Dasturlash', nameEn: 'Programming', nameRu: 'Программирование', kind: 'book' },
      { id: 'cat_b_ai', slug: 'ai', nameUz: "Sun'iy intellekt", nameEn: 'Artificial Intelligence', nameRu: 'Искусственный интеллект', kind: 'book' },
      { id: 'cat_b_en', slug: 'english', nameUz: 'Ingliz tili', nameEn: 'English', nameRu: 'Английский язык', kind: 'book' },
      { id: 'cat_c_math', slug: 'mathematics', nameUz: 'Matematika', nameEn: 'Mathematics', nameRu: 'Математика', kind: 'competition' },
      { id: 'cat_c_prog', slug: 'programming', nameUz: 'Dasturlash', nameEn: 'Programming', nameRu: 'Программирование', kind: 'competition' },
      { id: 'cat_c_ai', slug: 'ai-ml', nameUz: 'AI / ML', nameEn: 'AI / ML', nameRu: 'AI / ML', kind: 'competition' },
      { id: 'cat_c_sci', slug: 'science', nameUz: 'Tabiiy fanlar', nameEn: 'Science', nameRu: 'Наука', kind: 'competition' },
    ],
    courses: [
      {
        id: 'course_math_olymp',
        slug: 'olimpiada-matematikasi-algebra-geometriya',
        categorySlug: 'mathematics',
        titleUz: 'Olimpiada Matematikasi: Algebra va Geometriya',
        titleEn: 'Olympiad Mathematics: Algebra & Geometry',
        titleRu: 'Олимпиадная математика: Алгебра и геометрия',
        descriptionUz: "Tenglamalar, tengsizliklar, funksional bog'liqlik va Yevklid geometriyasini chuqur tahlil qilib, respublika va xalqaro olimpiadalarga tizimli tayyorlaning.",
        descriptionEn: 'Master inequalities, functional equations, and Euclidean proofs with step-by-step Olympiad strategies.',
        descriptionRu: 'Глубокое изучение неравенств, функциональных уравнений и геометрии Евклида для подготовки к олимпиадам.',
        thumbnailUrl: '/src/assets/images/course_math_geometry_1798003066913.jpg',
        instructorId: 'seed_inst_1',
        instructorName: 'Prof. Sardorbek Karimov',
        instructorRole: 'Matematika kafedrasi · IMO murabbiyi',
        level: 'advanced',
        gradeRange: '8–11 sinf',
        priceUzs: 0,
        isPremium: false,
        isPublished: true,
        ratingAvg: 4.9,
        ratingCount: 128,
        enrolledCount: 842,
        language: 'uz',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'course_python_ai',
        slug: 'python-va-suniy-intellekt-asoslari',
        categorySlug: 'artificial-intelligence',
        titleUz: "Python va Sun'iy Intellekt Asoslari",
        titleEn: 'Python & Artificial Intelligence Foundations',
        titleRu: 'Основы Python и искусственного интеллекта',
        descriptionUz: "Noldan Python dasturlash, ma'lumotlar tuzilmalari, mashinaviy o'qitish algoritmlari va Gemini API bilan amaliy loyihalar yaratishni o'rganing.",
        descriptionEn: 'Learn Python from scratch, data structures, machine learning fundamentals, and real AI applications.',
        descriptionRu: 'Изучите Python с нуля, структуры данных, основы машинного обучения и создание реальных AI-проектов.',
        thumbnailUrl: '/src/assets/images/course_ai_programming_1798003067674.jpg',
        instructorId: 'seed_inst_2',
        instructorName: 'Dilnoza Rahimova',
        instructorRole: 'Senior ML Engineer · Mentor',
        level: 'beginner',
        gradeRange: '7–11 sinf',
        priceUzs: 290000,
        isPremium: true,
        isPublished: true,
        ratingAvg: 4.8,
        ratingCount: 94,
        enrolledCount: 615,
        language: 'uz',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'course_physics_optics',
        slug: 'fizika-mexanika-va-optika',
        categorySlug: 'physics',
        titleUz: 'Fizika: Mexanika, Elektr va Optika',
        titleEn: 'Physics: Mechanics, Electricity & Optics',
        titleRu: 'Физика: Механика, электричество и оптика',
        descriptionUz: "DTM va xalqaro imtihonlar uchun muhim fizik qonuniyatlar, murakkab masalalar tahlili va laboratoriya hodisalarini vizual tushuntirish.",
        descriptionEn: 'Core physics laws, multi-step exam problems, and visual explanations of mechanics and optics.',
        descriptionRu: 'Ключевые законы физики, разбор сложных задач для экзаменов и наглядные объяснения оптики.',
        thumbnailUrl: '/src/assets/images/course_physics_quantum_1798003068225.jpg',
        instructorId: 'seed_inst_3',
        instructorName: 'Rustamjon Tursunov',
        instructorRole: 'Fizika o‘qituvchisi · PhD',
        level: 'intermediate',
        gradeRange: '9–11 sinf',
        priceUzs: 0,
        isPremium: false,
        isPublished: true,
        ratingAvg: 4.7,
        ratingCount: 73,
        enrolledCount: 519,
        language: 'uz',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'course_ielts_academic',
        slug: 'ielts-academic-7-5-strategiyalari',
        categorySlug: 'english',
        titleUz: 'IELTS Academic: 7.5+ Strategiyalari',
        titleEn: 'IELTS Academic: 7.5+ Strategies',
        titleRu: 'IELTS Academic: Стратегии на 7.5+',
        descriptionUz: "Writing Task 1/2 insho tuzilishi, Reading vaqtni boshqarish, Listening diqqat mashqlari va Speaking ravonligini AI tekshiruvi bilan oshiring.",
        descriptionEn: 'Structured Writing Task 1/2 mastery, Reading pacing, Listening drills, and Speaking fluency with AI feedback.',
        descriptionRu: 'Структура эссе Writing Task 1/2, тайм-менеджмент в Reading и практика Speaking с анализом AI.',
        thumbnailUrl: '/src/assets/images/course_english_ielts_1798003067723.jpg',
        instructorId: 'seed_inst_4',
        instructorName: 'Madina Alimova',
        instructorRole: 'IELTS 8.5 · Ingliz tili mutaxassisi',
        level: 'intermediate',
        gradeRange: '9–11 sinf',
        priceUzs: 240000,
        isPremium: true,
        isPublished: true,
        ratingAvg: 4.9,
        ratingCount: 162,
        enrolledCount: 980,
        language: 'en',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'course_chem_organic',
        slug: 'umumiy-va-organik-kimyo-dtm',
        categorySlug: 'science',
        titleUz: 'Umumiy va Organik Kimyo: DTM Tayyorgarlik',
        titleEn: 'General & Organic Chemistry: Exam Prep',
        titleRu: 'Общая и органическая химия: Подготовка к экзамену',
        descriptionUz: "Molekulyar tuzilish, oksidlanish-qaytarilish reaksiyalari, stexiometriya va organik birikmalar zanjirlarini qisqa usullarda yeching.",
        descriptionEn: 'Solve stoichiometry, redox reactions, and organic synthesis chains with intuitive visual frameworks.',
        descriptionRu: 'Освойте стехиометрию, окислительно-восстановительные реакции и органические цепочки превращений.',
        thumbnailUrl: '/src/assets/images/course_chemistry_science_1798003069771.jpg',
        instructorId: 'seed_inst_5',
        instructorName: 'Nodira Yusupova',
        instructorRole: 'Kimyo fani nomzodi',
        level: 'beginner',
        gradeRange: '8–11 sinf',
        priceUzs: 0,
        isPremium: false,
        isPublished: true,
        ratingAvg: 4.8,
        ratingCount: 54,
        enrolledCount: 387,
        language: 'uz',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'course_dtm_combo',
        slug: 'dtm-majburiy-va-asosiy-fanlar-intensiv',
        categorySlug: 'exam-preparation',
        titleUz: 'DTM Intensiv: Matematika va Mantiqiy Fikrlash',
        titleEn: 'National Exam Intensive: Quantitative Reasoning',
        titleRu: 'Интенсив к экзамену: Математика и логика',
        descriptionUz: "Imtihon sharoitida vaqtni to'g'ri taqsimlash, tezkor hisoblash usullari va eng ko'p tushadigan 120 ta masala turining to'liq tahlili.",
        descriptionEn: 'Time-management tactics, fast mental math, and deep breakdowns of high-frequency exam question types.',
        descriptionRu: 'Тактика распределения времени, быстрый счет и разбор наиболее частых экзаменационных задач.',
        thumbnailUrl: '/src/assets/images/hero_educore_academy_1798003066996.jpg',
        instructorId: 'seed_inst_1',
        instructorName: 'Prof. Sardorbek Karimov',
        instructorRole: 'Oliy toifali pedagog',
        level: 'intermediate',
        gradeRange: '10–11 sinf',
        priceUzs: 195000,
        isPremium: false,
        isPublished: true,
        ratingAvg: 4.9,
        ratingCount: 88,
        enrolledCount: 704,
        language: 'uz',
        createdAt: now,
        updatedAt: now,
      },
    ],
    courseModules: SEED_COURSE_MODULES.map((m) => ({ ...m })),
    lessons: SEED_LESSONS.map((l) => ({ ...l })),
    enrollments: [],
    reviews: [
      {
        id: 'rev_1',
        courseId: 'course_math_olymp',
        userId: 'seed_user_1',
        userName: 'Jasur Bekmurodov',
        rating: 5,
        comment: "Koshi tengsizligini tushunishim ancha osonlashdi. AI ustoz bilan mashq qilish juda qulay.",
        createdAt: now,
      },
      {
        id: 'rev_2',
        courseId: 'course_python_ai',
        userId: 'seed_user_2',
        userName: 'Sevara Normatova',
        rating: 5,
        comment: "Python va AI asoslarini o'zbek tilida bunday tizimli tushuntirilganini birinchi marta ko'rdim.",
        createdAt: now,
      },
    ],
    certificates: [],
    quizzes: [
      {
        id: 'quiz_math_alg',
        title: 'Algebra: Tenglamalar va Tengsizliklar (9-sinf)',
        subject: 'Matematika',
        topic: 'Kvadrat tenglamalar va Viyet teoremasi',
        grade: '9-sinf',
        difficulty: 'medium',
        timeLimitMinutes: 10,
        language: 'uz',
        isAIGenerated: false,
        isPremium: false,
        creatorId: 'seed_inst_1',
        createdAt: now,
        questions: [
          {
            id: 'q1',
            type: 'multiple_choice',
            prompt: 'x² - 7x + 12 = 0 tenglama ildizlari yig‘indisi va ko‘paytmasini toping.',
            options: [
              { id: 'a', text: 'Yig‘indisi 7, ko‘paytmasi 12', isCorrect: true },
              { id: 'b', text: 'Yig‘indisi -7, ko‘paytmasi 12', isCorrect: false },
              { id: 'c', text: 'Yig‘indisi 12, ko‘paytmasi 7', isCorrect: false },
              { id: 'd', text: 'Yig‘indisi 7, ko‘paytmasi -12', isCorrect: false },
            ],
            correctAnswer: 'a',
            explanation: 'Viyet teoremasiga ko‘ra x₁ + x₂ = -b/a = 7 va x₁·x₂ = c/a = 12.',
            points: 10,
          },
          {
            id: 'q2',
            type: 'true_false',
            prompt: 'Diskriminant D < 0 bo‘lsa, kvadrat tenglama haqiqiy ildizga ega emas.',
            options: [
              { id: 'true', text: 'To‘g‘ri', isCorrect: true },
              { id: 'false', text: 'Noto‘g‘ri', isCorrect: false },
            ],
            correctAnswer: 'true',
            explanation: 'Manfiy sondan haqiqiy kvadrat ildiz chiqmaydi, shuning uchun D < 0 da haqiqiy ildiz mavjud emas.',
            points: 10,
          },
          {
            id: 'q3',
            type: 'multiple_choice',
            prompt: 'x > 0 bo‘lganda, x + 9/x ifodaning eng kichik qiymati nechaga teng?',
            options: [
              { id: 'a', text: '3', isCorrect: false },
              { id: 'b', text: '6', isCorrect: true },
              { id: 'c', text: '9', isCorrect: false },
              { id: 'd', text: '12', isCorrect: false },
            ],
            correctAnswer: 'b',
            explanation: 'AM-GM tengsizligi: x + 9/x ≥ 2√(x · 9/x) = 2 · 3 = 6.',
            points: 15,
          },
          {
            id: 'q4',
            type: 'short_answer',
            prompt: '2x + 5 = 17 tenglamaning ildizini son bilan kiriting.',
            options: [],
            correctAnswer: '6',
            explanation: '2x = 17 - 5 = 12, demak x = 6.',
            points: 10,
          },
        ],
      },
      {
        id: 'quiz_physics_mech',
        title: 'Fizika: Mexanika va Energiya',
        subject: 'Fizika',
        topic: 'Nyuton qonunlari',
        grade: '10-sinf',
        difficulty: 'medium',
        timeLimitMinutes: 8,
        language: 'uz',
        isAIGenerated: false,
        isPremium: false,
        creatorId: 'seed_inst_3',
        createdAt: now,
        questions: [
          {
            id: 'pq1',
            type: 'multiple_choice',
            prompt: 'Massasi 4 kg bo‘lgan jismga 20 N kuch ta’sir etsa, uning tezlanishi qanday bo‘ladi?',
            options: [
              { id: 'a', text: '2 m/s²', isCorrect: false },
              { id: 'b', text: '5 m/s²', isCorrect: true },
              { id: 'c', text: '80 m/s²', isCorrect: false },
              { id: 'd', text: '0.2 m/s²', isCorrect: false },
            ],
            correctAnswer: 'b',
            explanation: 'Nyutonning 2-qonuniga ko‘ra a = F / m = 20 / 4 = 5 m/s².',
            points: 10,
          },
          {
            id: 'pq2',
            type: 'true_false',
            prompt: 'Vakuumda barcha jismlar massasidan qat’i nazar bir xil tezlanish bilan tushadi.',
            options: [
              { id: 'true', text: 'To‘g‘ri', isCorrect: true },
              { id: 'false', text: 'Noto‘g‘ri', isCorrect: false },
            ],
            correctAnswer: 'true',
            explanation: 'Havo qarshiligi bo‘lmaganda faqat erkin tushish tezlanishi g ≈ 9.81 m/s² ta’sir qiladi.',
            points: 10,
          },
          {
            id: 'pq3',
            type: 'short_answer',
            prompt: 'Tezligi 6 m/s bo‘lgan 2 kg massali jismning kinetik energiyasi (J) nechaga teng?',
            options: [],
            correctAnswer: '36',
            explanation: 'E_k = m·v² / 2 = 2 · 36 / 2 = 36 J.',
            points: 15,
          },
        ],
      },
      {
        id: 'quiz_prog_py',
        title: 'Python & Algorithms Foundations',
        subject: 'Dasturlash',
        topic: 'Ma’lumotlar tuzilmalari',
        grade: '10-sinf',
        difficulty: 'easy',
        timeLimitMinutes: 10,
        language: 'en',
        isAIGenerated: false,
        isPremium: false,
        creatorId: 'seed_inst_2',
        createdAt: now,
        questions: [
          {
            id: 'py1',
            type: 'multiple_choice',
            prompt: 'What is the average time complexity of searching for a key in a Python dictionary?',
            options: [
              { id: 'a', text: 'O(1)', isCorrect: true },
              { id: 'b', text: 'O(n)', isCorrect: false },
              { id: 'c', text: 'O(log n)', isCorrect: false },
              { id: 'd', text: 'O(n²)', isCorrect: false },
            ],
            correctAnswer: 'a',
            explanation: 'Python dictionaries use hash tables, giving O(1) average lookup time.',
            points: 10,
          },
          {
            id: 'py2',
            type: 'true_false',
            prompt: 'Tuples in Python are immutable after creation.',
            options: [
              { id: 'true', text: 'True', isCorrect: true },
              { id: 'false', text: 'False', isCorrect: false },
            ],
            correctAnswer: 'true',
            explanation: 'Unlike lists, tuples cannot be modified in place.',
            points: 10,
          },
        ],
      },
    ],
    quizAttempts: [],
    books: buildSeedBooks(now),
    bookProgress: [],
    videos: buildSeedVideos(now),
    videoProgress: [],
    mentorProfiles: [
      {
        id: 'mentor_1',
        userId: 'seed_mentor_1',
        mentorCode: 'MNT-1042',
        fullName: 'Sardorbek Karimov',
        title: 'Matematika & IMO Olimpiada murabbiyi',
        subjects: ['Matematika', 'Algebra', 'Geometriya'],
        bio: "12 yillik pedagogik tajriba, xalqaro olimpiada sovrindorlari ustozi.",
        languages: ['uz', 'ru', 'en'],
        availability: 'available',
        experienceYears: 12,
        rating: 4.95,
        sessionsCompleted: 318,
      },
      {
        id: 'mentor_2',
        userId: 'seed_mentor_2',
        mentorCode: 'MNT-2085',
        fullName: 'Dilnoza Rahimova',
        title: 'Senior Python & AI Engineering Mentor',
        subjects: ['Dasturlash', "Sun'iy intellekt", 'Algoritmlar'],
        bio: "ML tizimlari, Python va texnik intervyularga tayyorlash bo'yicha mutaxassis.",
        languages: ['uz', 'en'],
        availability: 'available',
        experienceYears: 7,
        rating: 4.9,
        sessionsCompleted: 245,
      },
      {
        id: 'mentor_3',
        userId: 'seed_mentor_3',
        mentorCode: 'MNT-3119',
        fullName: 'Madina Alimova',
        title: 'IELTS 8.5 & Akademik Ingliz tili mentori',
        subjects: ['Ingliz tili', 'IELTS Writing', 'Speaking'],
        bio: "Chet el universitetlariga grant yutish va insho tahlili bo'yicha 500+ o'quvchi.",
        languages: ['uz', 'en', 'ru'],
        availability: 'busy',
        experienceYears: 8,
        rating: 4.92,
        sessionsCompleted: 412,
      },
    ],
    mentorRequests: [],
    chats: [],
    chatMessages: [],
    aiConversations: [],
    aiMessages: [],
    competitions: [
      {
        id: 'comp_math_spring',
        titleUz: 'EduCore Respublika Matematika Olimpiadasi',
        titleEn: 'EduCore National Mathematics Olympiad',
        titleRu: 'Республиканская олимпиада по математике',
        categorySlug: 'mathematics',
        description: "8–11 sinf o‘quvchilari uchun algebra, sonlar nazariyasi va geometriya bo‘yicha ochiq respublika olimpiadasi.",
        rules: "Har bir masala (A, B, C, D, E) alohida baholanadi. Yechimni qadamma-qadam asoslab yozing. Plagiat aniqlansa, natija bekor qilinadi.",
        prizeText: '1-o‘rin: EduCore Pro yillik + Oltin diplom va 500 XP',
        difficulty: 'national',
        startsAt: plusDays(-1),
        endsAt: plusDays(12),
        maxParticipants: 1000,
        registeredCount: 284,
        status: 'live',
        visibility: 'public',
        allowedUserIds: [],
        minLeaderboardRank: null,
        problems: [
          {
            id: 'prob_ms_a',
            label: 'A',
            title: 'Chiziqli va kvadrat bog‘lanish',
            statement: "Haqiqiy x va y sonlari x + y = 10 va xy = 21 shartlarni qanoatlantiradi.\nx³ + y³ ning aniq qiymatini toping va har bir bosqichni asoslab ko‘rsating.",
            points: 15,
            difficulty: 'easy',
            timeLimit: '15 daqiqa',
          },
          {
            id: 'prob_ms_b',
            label: 'B',
            title: 'Bo‘linish qoidasi va qoldiq',
            statement: "n musbat butun son. Agar n² + 5n + 13 soni 121 ga qoldiqsiz bo‘linsa, n ning barcha mumkin bo‘lgan qiymatlarini toping yoki bunday n mavjud emasligini isbotlang.",
            points: 20,
            difficulty: 'medium',
            timeLimit: '25 daqiqa',
          },
          {
            id: 'prob_ms_c',
            label: 'C',
            title: 'Koshi tengsizligi qo‘llanilishi',
            statement: "a, b, c > 0 haqiqiy sonlar uchun abc = 1 bo‘lsin.\nQuyidagi tengsizlikni isbotlang:\n(a + 1)(b + 1)(c + 1) ≥ 8.",
            points: 25,
            difficulty: 'medium',
            timeLimit: '25 daqiqa',
          },
          {
            id: 'prob_ms_d',
            label: 'D',
            title: 'Uchburchak va ichki chizilgan aylana',
            statement: "ABC uchburchakda AB = 13, BC = 14, AC = 15.\nUchburchakning yuzasini, ichki chizilgan aylana radiusi r ni va tashqi chizilgan aylana radiusi R ni toping.",
            points: 20,
            difficulty: 'hard',
            timeLimit: '25 daqiqa',
          },
          {
            id: 'prob_ms_e',
            label: 'E',
            title: 'Funksional tenglama',
            statement: "Barcha x, y ∈ ℝ uchun f(x + y) = f(x) + f(y) + 2xy shartni qanoatlantiruvchi va f(1) = 3 bo‘lgan barcha uzluksiz f: ℝ → ℝ funksiyalarni toping.",
            points: 20,
            difficulty: 'olympiad',
            timeLimit: '30 daqiqa',
          },
        ],
        sampleProblem: "n musbat butun son. Agar n² + 5n + 13 soni 121 ga qoldiqsiz bo‘linsa, n ning barcha mumkin bo‘lgan qiymatlarini toping yoki bunday n mavjud emasligini isbotlang.",
        createdAt: now,
      },
      {
        id: 'comp_algo_cup',
        titleUz: 'Algorithm Cup: Tezkor Dasturlash',
        titleEn: 'Algorithm Cup: Competitive Programming',
        titleRu: 'Algorithm Cup: Спортивное программирование',
        categorySlug: 'programming',
        description: "Python, C++ yoki JavaScript tillarida A–D bo‘limlaridan iborat algoritmik musobaqa.",
        rules: "Har bir masala uchun kod hamda vaqt/xotira murakkabligini (Big-O) qisqa izohlab yuboring.",
        prizeText: 'Top 10: Rasmiy diplom + 350 XP',
        difficulty: 'regional',
        startsAt: plusDays(-0.1),
        endsAt: plusDays(18),
        maxParticipants: 750,
        registeredCount: 209,
        status: 'live',
        visibility: 'public',
        allowedUserIds: [],
        minLeaderboardRank: null,
        problems: [
          {
            id: 'prob_ac_a',
            label: 'A',
            title: 'Eng uzun qism-massiv',
            statement: "Uzunligi N bo‘lgan musbat sonlar massivida yig‘indisi K ga teng eng uzun uzluksiz qism-massiv uzunligini O(N) vaqtda topadigan algoritm yozing.",
            inputFormat: 'Birinchi qatorda N va K, ikkinchi qatorda N ta son.',
            outputFormat: 'Eng uzun qism-massiv uzunligi (yo‘q bo‘lsa 0).',
            examples: [{ input: '6 9\n1 2 3 4 2 1', output: '3' }],
            points: 20,
            difficulty: 'easy',
            timeLimit: '1 soniya',
          },
          {
            id: 'prob_ac_b',
            label: 'B',
            title: 'Qavslar muvozanati',
            statement: "Faqat (), [], {} belgilaridan iborat satr beriladi. Qavslar to‘g‘ri va ketma-ket yopilganini tekshiruvchi funksiyani yozing.",
            examples: [{ input: '{[()]}', output: 'YES' }, { input: '{[(])}', output: 'NO' }],
            points: 25,
            difficulty: 'medium',
            timeLimit: '1 soniya',
          },
          {
            id: 'prob_ac_c',
            label: 'C',
            title: 'Dinamik dasturlash: Tangalar',
            statement: "S summani berilgan tanga nominallari [c₁, c₂, ..., cₘ] yordamida eng kam miqdordagi tangalar bilan yig‘ish usulini toping.",
            examples: [{ input: 'S=11, coins=[1, 5, 6]', output: '2 (5+6)' }],
            points: 30,
            difficulty: 'hard',
            timeLimit: '2 soniya',
          },
          {
            id: 'prob_ac_d',
            label: 'D',
            title: 'Grafda eng qisqa yo‘l',
            statement: "Vaznli yo‘naltirilmagan grafda 1-tugundan N-tugungacha eng qisqa yo‘lni Dijkstra algoritmi yordamida toping va kodini keltiring.",
            points: 25,
            difficulty: 'olympiad',
            timeLimit: '2 soniya',
          },
        ],
        sampleProblem: "Uzunligi N bo‘lgan massivda yig‘indisi K ga teng eng uzun uzluksiz qism-massiv uzunligini O(N) da toping.",
        createdAt: now,
      },
      {
        id: 'comp_ai_hackathon',
        titleUz: 'Yoshlar AI / ML Chellenji 2026',
        titleEn: 'Youth AI / ML Challenge 2026',
        titleRu: 'Молодежный AI / ML Челлендж 2026',
        categorySlug: 'ai-ml',
        description: "O‘zbek tilida ta’limni yaxshilovchi AI yechim, ML model yoki prompt arxitekturasi bo‘yicha ochiq chellenj.",
        rules: "Boshlanish vaqti kelishi bilan A–C topshiriqlar avtomatik ochiladi.",
        prizeText: '1-o‘rin: Mentorlik granti + Maxsus diplom',
        difficulty: 'international',
        startsAt: plusDays(5),
        endsAt: plusDays(24),
        maxParticipants: 500,
        registeredCount: 162,
        status: 'upcoming',
        visibility: 'public',
        allowedUserIds: [],
        minLeaderboardRank: null,
        problems: [
          {
            id: 'prob_ai_a',
            label: 'A',
            title: 'Xatoni tasniflovchi AI sxemasi',
            statement: "Maktab o‘quvchilari uchun matematika yechimlaridagi xatolarni avtomatik tasniflovchi AI tizim arxitekturasini chizib tushuntiring.",
            points: 30,
            difficulty: 'medium',
          },
          {
            id: 'prob_ai_b',
            label: 'B',
            title: 'Ma’lumotlar to‘plamini tozalash',
            statement: "O‘zbek tilidagi test savollari datasetida dublikat va shovqinli yozuvlarni filtrlash algoritmi va metrikalarini yozing.",
            points: 35,
            difficulty: 'hard',
          },
          {
            id: 'prob_ai_c',
            label: 'C',
            title: 'Sokratik Prompt Injiniringi',
            statement: "O‘quvchiga tayyor javob bermasdan, 3 qadamli savollar orqali to‘g‘ri yechimga olib boruvchi tizim promptini yarating.",
            points: 35,
            difficulty: 'olympiad',
          },
        ],
        sampleProblem: "Maktab o‘quvchilari uchun matematika xatolarini avtomatik tasniflovchi AI tizim arxitekturasini tavsiflang.",
        createdAt: now,
      },
      {
        id: 'comp_elite_secret',
        titleUz: 'Yopiq Elita Olimpiadasi (Top 10)',
        titleEn: 'Closed Elite Olympiad (Top 10)',
        titleRu: 'Закрытая Элитная Олимпиада (Топ-10)',
        categorySlug: 'mathematics',
        description: "Faqat global reytingda Top 10 ga kirgan yoki Administrator tomonidan maxsus taklif etilgan o‘quvchilar uchun maxfiy final bosqichi.",
        rules: "Maxfiy olimpiada masalalarini tarqatish taqiqlanadi. Har bir yechim shaxsiy tarzda baholanadi.",
        prizeText: '1-o‘rin: Rasmiy Oltin Diplom + EduCore Pro + 1000 XP',
        difficulty: 'international',
        startsAt: plusDays(-1),
        endsAt: plusDays(30),
        maxParticipants: 50,
        registeredCount: 6,
        status: 'live',
        visibility: 'private',
        allowedUserIds: [],
        minLeaderboardRank: 10,
        problems: [
          {
            id: 'prob_el_a',
            label: 'A',
            title: 'Modulli arifmetika va tub sonlar',
            statement: "p > 3 tub son bo‘lsin. p² - 1 soni har doim 24 ga qoldiqsiz bo‘linishini to‘liq isbotlang.",
            points: 25,
            difficulty: 'medium',
          },
          {
            id: 'prob_el_b',
            label: 'B',
            title: 'Kombinatorika: Dirixle prinsipi',
            statement: "1 dan 2n gacha bo‘lgan sonlardan istalgan (n + 1) tasi tanlab olinganda, ularning orasida biri ikkinchisiga bo‘linadigan juftlik albatta topilishini isbotlang.",
            points: 35,
            difficulty: 'hard',
          },
          {
            id: 'prob_el_c',
            label: 'C',
            title: 'Olimpiada invariantlari',
            statement: "Doskada 1, 2, ..., 2026 sonlari yozilgan. Har qadamda istalgan ikki a, b soni o‘chirilib, o‘rniga a + b + ab yoziladi. Oxirida qoladigan yagona sonni toping.",
            points: 40,
            difficulty: 'olympiad',
          },
        ],
        sampleProblem: "Maxfiy olimpiada: kirish faqat taklif etilganlar yoki Top 10 reyting a’zolari uchun.",
        createdAt: now,
      },
    ],
    competitionRegistrations: [],
    achievements: [
      {
        id: 'ach_first_ai',
        code: 'first_ai_chat',
        titleUz: 'Birinchi savol',
        titleEn: 'First Inquiry',
        titleRu: 'Первый вопрос',
        descriptionUz: 'EduCore AI Ustoz bilan ilk muloqotni boshladingiz.',
        descriptionEn: 'Started your first session with EduCore AI Tutor.',
        descriptionRu: 'Начали первый диалог с EduCore AI Устоз.',
        xpReward: 50,
        requirementType: 'ai_chats',
        requirementValue: 1,
      },
      {
        id: 'ach_quiz_master',
        code: 'quiz_pioneer',
        titleUz: 'Test kashfiyotchisi',
        titleEn: 'Quiz Pioneer',
        titleRu: 'Пионер тестов',
        descriptionUz: 'Ilk testni muvaffaqiyatli yakunladingiz.',
        descriptionEn: 'Completed your first quiz assessment.',
        descriptionRu: 'Успешно завершили свой первый тест.',
        xpReward: 75,
        requirementType: 'quizzes',
        requirementValue: 1,
      },
      {
        id: 'ach_lesson_3',
        code: 'steady_learner',
        titleUz: 'Barqaror o‘quvchi',
        titleEn: 'Steady Learner',
        titleRu: 'Упорный ученик',
        descriptionUz: '3 ta darsni to‘liq tugatdingiz.',
        descriptionEn: 'Completed 3 course lessons.',
        descriptionRu: 'Завершили 3 урока.',
        xpReward: 100,
        requirementType: 'lessons',
        requirementValue: 3,
      },
      {
        id: 'ach_xp_500',
        code: 'rising_scholar',
        titleUz: 'Yuksalayotgan bilimdon',
        titleEn: 'Rising Scholar',
        titleRu: 'Восходящий ученый',
        descriptionUz: 'Jami 500 XP dan ortiq ball to‘pladingiz.',
        descriptionEn: 'Accumulated over 500 total XP.',
        descriptionRu: 'Набрали более 500 XP.',
        xpReward: 120,
        requirementType: 'xp',
        requirementValue: 500,
      },
      {
        id: 'ach_comp_1',
        code: 'olympiad_spirit',
        titleUz: 'Olimpiadachi',
        titleEn: 'Olympiad Spirit',
        titleRu: 'Олимпиец',
        descriptionUz: 'Ilk olimpiada yoki musobaqaga ro‘yxatdan o‘tdingiz.',
        descriptionEn: 'Registered for your first competition.',
        descriptionRu: 'Зарегистрировались на первую олимпиаду.',
        xpReward: 80,
        requirementType: 'competitions',
        requirementValue: 1,
      },
    ],
    userAchievements: [],
    challenges: [
      {
        id: 'ch_daily_ai',
        titleUz: 'AI Ustoz bilan 1 ta mavzuni tahlil qiling',
        titleEn: 'Explore 1 topic with AI Tutor',
        titleRu: 'Разберите 1 тему с AI-наставником',
        kind: 'daily',
        xpReward: 40,
        targetAction: 'ai_chat',
        targetCount: 1,
      },
      {
        id: 'ch_daily_quiz',
        titleUz: 'Bugun kamida 1 ta test yeching',
        titleEn: 'Complete at least 1 quiz today',
        titleRu: 'Пройдите хотя бы 1 тест сегодня',
        kind: 'daily',
        xpReward: 50,
        targetAction: 'quiz',
        targetCount: 1,
      },
      {
        id: 'ch_weekly_lesson',
        titleUz: 'Hafta davomida 2 ta darsni tugating',
        titleEn: 'Complete 2 lessons this week',
        titleRu: 'Завершите 2 урока на этой неделе',
        kind: 'weekly',
        xpReward: 120,
        targetAction: 'lesson',
        targetCount: 2,
      },
    ],
    challengeClaims: [],
    xpTransactions: [],
    notifications: [],
    orders: [],
    aiUsageLogs: [],
    auditLogs: [],
    announcements: [
      {
        id: 'news_pdf_launch',
        title: "Haqiqiy PDF darsliklar, elektron kitoblar va rasmiy sertifikatlar ishga tushdi",
        body: "Endi EduCore-AI dagi har bir kurs darsi, raqamli kutubxona kitobi va qo‘lga kiritilgan sertifikatni brauzer ichida haqiqiy A4 PDF ko‘rinishida ochish hamda qurilmangizga yuklab olish mumkin. O‘zbek lotin va kirill alifbolari to‘liq qo‘llab-quvvatlanadi, o‘qituvchilar esa kutubxonaga to‘g‘ridan-to‘g‘ri .pdf fayllarni yuklashlari mumkin.",
        audience: 'all',
        category: 'release',
        isPinned: true,
        ctaLabel: 'Kutubxonaga o‘tish',
        ctaView: 'library',
        likes: [],
        views: 128,
        createdBy: 'EduCore-AI',
        createdAt: now,
      },
      {
        id: 'news_ai_analytics',
        title: "Admin panelda to‘liq AI tahlil va yangilangan tezkor sessiya himoyasi",
        body: "AI Ustoz va Admin AI Tahlil moduli endi barqaror sessiya boshqaruvi bilan ishlaydi — qayta ishga tushishlarda ham foydalanuvchi sessiyasi uzilmaydi. Administratorlar bir tugma bilan platforma faolligi, o‘sish ko‘rsatkichlari, daromad va kontent sifati bo‘yicha batafsil AI hisobot olishlari mumkin.",
        audience: 'all',
        category: 'platform',
        isPinned: false,
        ctaLabel: 'AI Ustozni sinash',
        ctaView: 'ai-tutor',
        likes: [],
        views: 94,
        createdBy: 'EduCore-AI',
        createdAt: now,
      },
      {
        id: 'ann_welcome',
        title: "EduCore-AI 2026 Bahorgi Olimpiadalariga ro'yxatdan o'tish ochildi",
        body: "Matematika, Dasturlash va AI/ML yo'nalishlarida qatnashing, yechimlaringizni topshiring va reytingda yuqori o‘rin egallab rasmiy PDF sertifikatga ega bo‘ling.",
        audience: 'all',
        category: 'olympiad',
        isPinned: false,
        ctaLabel: 'Olimpiadalarga o‘tish',
        ctaView: 'competitions',
        likes: [],
        views: 215,
        createdBy: 'EduCore-AI',
        createdAt: now,
      },
      {
        id: 'news_study_tips',
        title: "DTM va IELTS ga tayyorlanishda AI Ustozdan samarali foydalanish bo‘yicha 5 maslahat",
        body: "1. Tayyor javob so‘rash o‘rniga Sokratik rejimni tanlang.\n2. Har kuni AI kunlik o‘quv reja tuzdirib, vazifalarni belgilang.\n3. Kutubxonadagi boblar bo‘yicha AI konspekt va nazorat savollarini so‘rang.\n4. Haftasiga kamida 2 ta mavzulashtirilgan test ishlab, zaif fanlarni aniqlang.\n5. Qiyin masalalarni rasm yoki PDF shaklida yuborib bosqichma-bosqich tahlil qiling.",
        audience: 'students',
        category: 'tip',
        isPinned: false,
        ctaLabel: 'Testlarni boshlash',
        ctaView: 'quizzes',
        likes: [],
        views: 162,
        createdBy: 'EduCore-AI',
        createdAt: now,
      },
      {
        id: 'news_sklearn_ai_books',
        title: "Sun’iy intellekt bo‘yicha 2 ta yangi Scikit-Learn 40-darslik kitobi qo‘shildi",
        body: "Raqamli kutubxonaga muallif Azizbek Abduraimovning Scikit-Learn bo‘yicha 40 darsdan iborat to‘liq amaliy qo‘llanmasi (340 bet) va ixcham darslik kitobi (42 bet) joylandi. Bepul tarifda dastlabki 10 betini o‘qish mumkin, Plus / Pro obunachilari esa to‘liq kitobni o‘qib, yuklab olishlari mumkin.",
        audience: 'all',
        category: 'release',
        isPinned: true,
        ctaLabel: 'Kitoblarni ochish',
        ctaView: 'library',
        likes: [],
        views: 214,
        createdBy: 'EduCore-AI',
        createdAt: now,
      },
      {
        id: 'news_code_ai_studio',
        title: "Yangi maxsus Kod AI studiyasi ishga tushdi",
        body: "Python, JavaScript, TypeScript, C++, SQL, Scikit-Learn va HTML/CSS uchun alohida Kod AI yordamchisi endi tayyor! Kod yozish, xatolarni tuzatish, qadam-baqadam tushuntirish, optimallashtirish, unit-testlar yaratish va olimpiada yechimlarini bir joyda oling.",
        audience: 'all',
        category: 'platform',
        isPinned: true,
        ctaLabel: 'Kod AI ni ochish',
        ctaView: 'code-ai',
        likes: [],
        views: 187,
        createdBy: 'EduCore-AI',
        createdAt: now,
      },
      {
        id: 'news_role_panels',
        title: "O‘qituvchi, Mentor va Moderator uchun alohida boshqaruv panellari",
        body: "Endi har bir foydalanuvchi roli o‘zining qulay ish maydoniga ega: O‘qituvchi paneli (kurs, dars, test va kitoblar statistikasi), Mentor paneli (so‘rovlar va talabalar bilan ishlash), Moderator paneli (shikoyatlar va e’lonlarni boshqarish) hamda Talaba kabineti.",
        audience: 'all',
        category: 'platform',
        isPinned: false,
        ctaLabel: 'Rol paneliga o‘tish',
        ctaView: 'teacher-panel',
        likes: [],
        views: 146,
        createdBy: 'EduCore-AI',
        createdAt: now,
      },
      {
        id: 'news_olympiad_ae',
        title: "Yangilangan Olimpiada A–E tizimi: maxfiy va ochiq musobaqalar",
        body: "Ro‘yxatdan o‘tilgach, belgilangan vaqtda boshlanuvchi taymerli olimpiadalar endi A, B, D, E ko‘rinishidagi alohida masala bloklari bilan ishlaydi. Admin maxfiy (tanlanganlar yoki Top reyting uchun) hamda ochiq olimpiadalarni boshqaradi, g‘oliblarga esa rasmiy PDF diplom beriladi.",
        audience: 'students',
        category: 'olympiad',
        isPinned: false,
        ctaLabel: 'Olimpiadalarni ko‘rish',
        ctaView: 'competitions',
        likes: [],
        views: 173,
        createdBy: 'EduCore-AI',
        createdAt: now,
      },
      {
        id: 'news_pdf_preview_10',
        title: "Bepul 10 betlik PDF o‘qish va Premium to‘liq kutubxona imkoniyati",
        body: "Kutubxonadagi barcha kitoblarning dastlabki 10 betini ro‘yxatdan o‘tmasdan ham qorong‘u interfeysda qulay o‘qish mumkin. To‘liq hajmdagi kitoblar, yuklab olish va kengaytirilgan AI tahlil funksiyalari EduCore Plus / Pro obunalarida ochiladi.",
        audience: 'all',
        category: 'announcement',
        isPinned: false,
        ctaLabel: 'Tariflarni ko‘rish',
        ctaView: 'marketplace',
        likes: [],
        views: 159,
        createdBy: 'EduCore-AI',
        createdAt: now,
      },
      {
        id: 'news_daily_ai_10',
        title: "Kunlik 10 ta bepul AI so‘rovi va shaxsiy o‘quv intizomi",
        body: "Bepul tarifda AI Ustoz va Kod AI bo‘yicha kuniga 10 ta so‘rov limiti joriy qilindi — qolgan kunlik limitni dashboard, AI Ustoz va Kod AI sahifalarida real vaqtda kuzatishingiz mumkin. Plus va Pro tariflarda kunlik limit sezilarli oshiriladi.",
        audience: 'students',
        category: 'tip',
        isPinned: false,
        ctaLabel: 'AI Ustozga o‘tish',
        ctaView: 'ai-tutor',
        likes: [],
        views: 132,
        createdBy: 'EduCore-AI',
        createdAt: now,
      },
    ],
    reportedContent: [],
    dailyStudyPlans: [],
    codeAiHistory: [],
    platformSettings: {
      id: 'default',
      platformName: 'EduCore-AI',
      primaryAiModel: 'gemini-3.5-flash-lite',
      allowedAiModels: ['gemini-3.5-flash-lite', 'gemini-helium'],
      aiEnabled: true,
      aiSystemPromptOverride: '',
      freeDailyAiLimit: 10,
      premiumDailyAiLimit: 300,
      maxRequestSizeKb: 4096,
      marketplaceCommissionPercent: 15,
      manualPaymentCard: {
        enabled: true,
        cardNumber: '9860086602360850',
        cardExpiry: '12/27',
        cardHolder: 'Abdumannopova Odinaxon',
        bankName: 'HUMO',
        instructionsUz: "Belgilangan summani yuqoridagi kartaga o'tkazing. So'ng yuboruvchi ismi (yoki kartangiz oxirgi 4 raqami) va imkon bo'lsa to'lov cheki rasmini yuboring. Administrator tekshirgach, obuna yoki kurs faollashtiriladi.",
        instructionsEn: 'Transfer the exact amount to the card above, then submit your sender name (or last 4 card digits) and receipt screenshot. Access activates after admin verification.',
        instructionsRu: 'Переведите точную сумму на указанную карту, затем укажите имя отправителя (или последние 4 цифры карты) и прикрепите чек. Доступ активируется после проверки администратором.',
      },
      updatedAt: now,
      subscriptionPlans: [
        {
          id: 'plan_free',
          code: 'free',
          nameUz: 'Asosiy (Bepul)',
          nameEn: 'Starter (Free)',
          nameRu: 'Базовый (Бесплатно)',
          priceMonthlyUzs: 0,
          dailyAiLimit: 10,
          allowPdfAnalysis: false,
          allowExamPrep: true,
          allowPremiumCourses: false,
          featuresUz: [
            "Kuniga 10 ta AI Ustoz va Kod AI so'rovi",
            'Kitoblardan dastlabki 10 betni bepul PDF o‘qish',
            'Asosiy testlar va reytinglar',
            'Ochiq olimpiadalarda ishtirok etish',
          ],
          featuresEn: [
            '10 daily AI Tutor & Code AI prompts',
            'Free 10-page PDF preview for library books',
            'Core quizzes & leaderboards',
            'Public olympiad participation',
          ],
          featuresRu: [
            '10 запросов в день к AI-учителю и Код AI',
            'Бесплатный просмотр первых 10 страниц PDF-книг',
            'Базовые тесты и рейтинги',
            'Участие в открытых олимпиадах',
          ],
        },
        {
          id: 'plan_plus',
          code: 'plus',
          nameUz: 'EduCore Plus',
          nameEn: 'EduCore Plus',
          nameRu: 'EduCore Plus',
          priceMonthlyUzs: 79000,
          dailyAiLimit: 150,
          allowPdfAnalysis: true,
          allowExamPrep: true,
          allowPremiumCourses: true,
          featuresUz: [
            "Kuniga 150 ta AI Ustoz so'rovi",
            'PDF va rasm tahlili',
            "Shaxsiy AI o'quv reja va tahlil",
            'Premium kurslarga kirish',
          ],
          featuresEn: [
            '150 daily AI Tutor prompts',
            'PDF & image analysis',
            'Personalized AI study plans',
            'Access to premium courses',
          ],
          featuresRu: [
            '150 запросов к AI-учителю в день',
            'Анализ PDF и изображений',
            'Персональный учебный план AI',
            'Доступ к премиум-курсам',
          ],
        },
        {
          id: 'plan_pro',
          code: 'pro',
          nameUz: 'EduCore Pro',
          nameEn: 'EduCore Pro',
          nameRu: 'EduCore Pro',
          priceMonthlyUzs: 149000,
          dailyAiLimit: 300,
          allowPdfAnalysis: true,
          allowExamPrep: true,
          allowPremiumCourses: true,
          featuresUz: [
            "Kuniga 300 ta AI Ustoz so'rovi",
            'Cheksiz AI test generatori',
            'Eksklyuziv olimpiada tahlillari',
            'Prioritet mentor javoblari',
          ],
          featuresEn: [
            '300 daily AI Tutor prompts',
            'Unlimited AI quiz generator',
            'Exclusive olympiad breakdowns',
            'Priority mentor responses',
          ],
          featuresRu: [
            '300 запросов к AI-учителю в день',
            'Безлимитный генератор AI-тестов',
            'Эксклюзивные разборы олимпиад',
            'Приоритетные ответы менторов',
          ],
        },
      ],
    },
  };
}

let cachedDb: DatabaseSchema | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function getDb(): DatabaseSchema {
  if (cachedDb) return cachedDb;
  ensureDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      if (parsed && Array.isArray(parsed.users) && parsed.platformSettings) {
        let dirty = false;
        if (parsed.platformSettings.primaryAiModel === 'gemini-helium' && !(parsed.aiUsageLogs || []).some((l) => l.status === 'success')) {
          parsed.platformSettings.primaryAiModel = 'gemini-3.5-flash-lite';
          parsed.platformSettings.allowedAiModels = ['gemini-3.5-flash-lite', 'gemini-helium'];
          dirty = true;
        }
        if (!parsed.platformSettings.manualPaymentCard) {
          parsed.platformSettings.manualPaymentCard = {
            enabled: true,
            cardNumber: '9860086602360850',
            cardExpiry: '12/27',
            cardHolder: 'Abdumannopova Odinaxon',
            bankName: 'HUMO',
            instructionsUz: "Belgilangan summani yuqoridagi kartaga o'tkazing. So'ng yuboruvchi ismi (yoki kartangiz oxirgi 4 raqami) va imkon bo'lsa to'lov cheki rasmini yuboring. Administrator tekshirgach, obuna yoki kurs faollashtiriladi.",
            instructionsEn: 'Transfer the exact amount to the card above, then submit your sender name (or last 4 card digits) and receipt screenshot. Access activates after admin verification.',
            instructionsRu: 'Переведите точную сумму на указанную карту, затем укажите имя отправителя (или последние 4 цифры карты) и прикрепите чек. Доступ активируется после проверки администратором.',
          };
          dirty = true;
        }
        // Upgrade minimal seed modules/lessons to comprehensive curriculum while preserving custom records
        const seedModuleIds = new Set(SEED_COURSE_MODULES.map((m) => m.id));
        const seedLessonIds = new Set(SEED_LESSONS.map((l) => l.id));
        const hasAllSeedLessons = SEED_LESSONS.every((sl) => parsed.lessons.some((pl) => pl.id === sl.id));
        const hasShortSeedContent = SEED_LESSONS.some((sl) => {
          const existing = parsed.lessons.find((pl) => pl.id === sl.id);
          return existing && existing.content.length < 300;
        });
        if (!hasAllSeedLessons || hasShortSeedContent || parsed.courseModules.length < SEED_COURSE_MODULES.length) {
          const customModules = (parsed.courseModules || []).filter((m) => !seedModuleIds.has(m.id));
          const customLessons = (parsed.lessons || []).filter((l) => !seedLessonIds.has(l.id));
          parsed.courseModules = [...SEED_COURSE_MODULES.map((m) => ({ ...m })), ...customModules];
          parsed.lessons = [...SEED_LESSONS.map((l) => ({ ...l })), ...customLessons];
          dirty = true;
        }
        // Upgrade seed lesson video URLs if any still hold old placeholder IDs
        for (const sl of SEED_LESSONS) {
          if (sl.videoUrl) {
            const match = parsed.lessons.find((pl) => pl.id === sl.id);
            if (match && match.videoUrl !== sl.videoUrl && ['https://www.youtube.com/embed/I711_5o9B7U', 'https://www.youtube.com/embed/E_S_T_yO6U4'].includes(match.videoUrl || '')) {
              match.videoUrl = sl.videoUrl;
              dirty = true;
            }
          }
        }
        // Upgrade library books and videos to rich verified catalog while preserving custom entries
        const seedBookNow = new Date().toISOString();
        const seedBooks = buildSeedBooks(seedBookNow);
        const seedBookIds = new Set(seedBooks.map((b) => b.id));
        const hasAllSeedBooks = seedBooks.every((sb) => (parsed.books || []).some((pb) => pb.id === sb.id));
        if (!hasAllSeedBooks) {
          const customBooks = (parsed.books || []).filter((b) => !seedBookIds.has(b.id));
          parsed.books = [...seedBooks, ...customBooks];
          dirty = true;
        }
        // Ensure 'ai' book category exists, sync bundled AI PDF metadata, and set all authors to Azizbek Abduraimov
        if (!Array.isArray(parsed.categories)) {
          parsed.categories = [];
          dirty = true;
        }
        if (!parsed.categories.some((c) => c.kind === 'book' && c.slug === 'ai')) {
          parsed.categories.push({
            id: 'cat_b_ai',
            slug: 'ai',
            nameUz: "Sun'iy intellekt",
            nameEn: 'Artificial Intelligence',
            nameRu: 'Искусственный интеллект',
            kind: 'book',
          });
          dirty = true;
        }
        for (const sb of seedBooks) {
          const match = (parsed.books || []).find((pb) => pb.id === sb.id);
          if (match) {
            if (sb.pdfFilePath && match.pdfFilePath !== sb.pdfFilePath) {
              match.pdfFilePath = sb.pdfFilePath;
              dirty = true;
            }
            if (match.pages !== sb.pages) {
              match.pages = sb.pages;
              dirty = true;
            }
            if (sb.categorySlug === 'ai' && match.categorySlug !== 'ai') {
              match.categorySlug = 'ai';
              dirty = true;
            }
            if (sb.sampleContent.length > 0 && match.sampleContent.length === 0) {
              match.sampleContent = sb.sampleContent;
              dirty = true;
            }
          }
        }
        for (const b of parsed.books || []) {
          if (b.author !== 'Azizbek Abduraimov') {
            b.author = 'Azizbek Abduraimov';
            dirty = true;
          }
        }
        const seedVideos = buildSeedVideos(seedBookNow);
        const seedVideoIds = new Set(seedVideos.map((v) => v.id));
        const hasAllSeedVideos = seedVideos.every((sv) => (parsed.videos || []).some((pv) => pv.id === sv.id));
        const hasOldVideoUrl = (parsed.videos || []).some((pv) =>
          ['https://www.youtube.com/embed/I711_5o9B7U', 'https://www.youtube.com/embed/E_S_T_yO6U4', 'https://www.youtube.com/embed/zmdxMjvPER8'].includes(pv.embedUrl)
        );
        if (!hasAllSeedVideos || hasOldVideoUrl) {
          const customVideos = (parsed.videos || []).filter((v) => !seedVideoIds.has(v.id));
          parsed.videos = [...seedVideos, ...customVideos];
          dirty = true;
        }
        // Backfill rich News hub items without deleting admin/custom announcements
        const seedNewsItems: DatabaseSchema['announcements'] = [
          {
            id: 'news_pdf_launch',
            title: "Haqiqiy PDF darsliklar, elektron kitoblar va rasmiy sertifikatlar ishga tushdi",
            body: "Endi EduCore-AI dagi har bir kurs darsi, raqamli kutubxona kitobi va qo‘lga kiritilgan sertifikatni brauzer ichida haqiqiy A4 PDF ko‘rinishida ochish hamda qurilmangizga yuklab olish mumkin. O‘zbek lotin va kirill alifbolari to‘liq qo‘llab-quvvatlanadi, o‘qituvchilar esa kutubxonaga to‘g‘ridan-to‘g‘ri .pdf fayllarni yuklashlari mumkin.",
            audience: 'all',
            category: 'release',
            isPinned: true,
            ctaLabel: 'Kutubxonaga o‘tish',
            ctaView: 'library',
            likes: [],
            views: 128,
            createdBy: 'EduCore-AI',
            createdAt: seedBookNow,
          },
          {
            id: 'news_ai_analytics',
            title: "Admin panelda to‘liq AI tahlil va yangilangan tezkor sessiya himoyasi",
            body: "AI Ustoz va Admin AI Tahlil moduli endi barqaror sessiya boshqaruvi bilan ishlaydi — qayta ishga tushishlarda ham foydalanuvchi sessiyasi uzilmaydi. Administratorlar bir tugma bilan platforma faolligi, o‘sish ko‘rsatkichlari, daromad va kontent sifati bo‘yicha batafsil AI hisobot olishlari mumkin.",
            audience: 'all',
            category: 'platform',
            isPinned: false,
            ctaLabel: 'AI Ustozni sinash',
            ctaView: 'ai-tutor',
            likes: [],
            views: 94,
            createdBy: 'EduCore-AI',
            createdAt: seedBookNow,
          },
          {
            id: 'news_study_tips',
            title: "DTM va IELTS ga tayyorlanishda AI Ustozdan samarali foydalanish bo‘yicha 5 maslahat",
            body: "1. Tayyor javob so‘rash o‘rniga Sokratik rejimni tanlang.\n2. Har kuni AI kunlik o‘quv reja tuzdirib, vazifalarni belgilang.\n3. Kutubxonadagi boblar bo‘yicha AI konspekt va nazorat savollarini so‘rang.\n4. Haftasiga kamida 2 ta mavzulashtirilgan test ishlab, zaif fanlarni aniqlang.\n5. Qiyin masalalarni rasm yoki PDF shaklida yuborib bosqichma-bosqich tahlil qiling.",
            audience: 'students',
            category: 'tip',
            isPinned: false,
            ctaLabel: 'Testlarni boshlash',
            ctaView: 'quizzes',
            likes: [],
            views: 162,
            createdBy: 'EduCore-AI',
            createdAt: seedBookNow,
          },
          {
            id: 'news_sklearn_ai_books',
            title: "Sun’iy intellekt bo‘yicha 2 ta yangi Scikit-Learn 40-darslik kitobi qo‘shildi",
            body: "Raqamli kutubxonaga muallif Azizbek Abduraimovning Scikit-Learn bo‘yicha 40 darsdan iborat to‘liq amaliy qo‘llanmasi (340 bet) va ixcham darslik kitobi (42 bet) joylandi. Bepul tarifda dastlabki 10 betini o‘qish mumkin, Plus / Pro obunachilari esa to‘liq kitobni o‘qib, yuklab olishlari mumkin.",
            audience: 'all',
            category: 'release',
            isPinned: true,
            ctaLabel: 'Kitoblarni ochish',
            ctaView: 'library',
            likes: [],
            views: 214,
            createdBy: 'EduCore-AI',
            createdAt: seedBookNow,
          },
          {
            id: 'news_code_ai_studio',
            title: "Yangi maxsus Kod AI studiyasi ishga tushdi",
            body: "Python, JavaScript, TypeScript, C++, SQL, Scikit-Learn va HTML/CSS uchun alohida Kod AI yordamchisi endi tayyor! Kod yozish, xatolarni tuzatish, qadam-baqadam tushuntirish, optimallashtirish, unit-testlar yaratish va olimpiada yechimlarini bir joyda oling.",
            audience: 'all',
            category: 'platform',
            isPinned: true,
            ctaLabel: 'Kod AI ni ochish',
            ctaView: 'code-ai',
            likes: [],
            views: 187,
            createdBy: 'EduCore-AI',
            createdAt: seedBookNow,
          },
          {
            id: 'news_role_panels',
            title: "O‘qituvchi, Mentor va Moderator uchun alohida boshqaruv panellari",
            body: "Endi har bir foydalanuvchi roli o‘zining qulay ish maydoniga ega: O‘qituvchi paneli (kurs, dars, test va kitoblar statistikasi), Mentor paneli (so‘rovlar va talabalar bilan ishlash), Moderator paneli (shikoyatlar va e’lonlarni boshqarish) hamda Talaba kabineti.",
            audience: 'all',
            category: 'platform',
            isPinned: false,
            ctaLabel: 'Rol paneliga o‘tish',
            ctaView: 'teacher-panel',
            likes: [],
            views: 146,
            createdBy: 'EduCore-AI',
            createdAt: seedBookNow,
          },
          {
            id: 'news_olympiad_ae',
            title: "Yangilangan Olimpiada A–E tizimi: maxfiy va ochiq musobaqalar",
            body: "Ro‘yxatdan o‘tilgach, belgilangan vaqtda boshlanuvchi taymerli olimpiadalar endi A, B, D, E ko‘rinishidagi alohida masala bloklari bilan ishlaydi. Admin maxfiy (tanlanganlar yoki Top reyting uchun) hamda ochiq olimpiadalarni boshqaradi, g‘oliblarga esa rasmiy PDF diplom beriladi.",
            audience: 'students',
            category: 'olympiad',
            isPinned: false,
            ctaLabel: 'Olimpiadalarni ko‘rish',
            ctaView: 'competitions',
            likes: [],
            views: 173,
            createdBy: 'EduCore-AI',
            createdAt: seedBookNow,
          },
          {
            id: 'news_pdf_preview_10',
            title: "Bepul 10 betlik PDF o‘qish va Premium to‘liq kutubxona imkoniyati",
            body: "Kutubxonadagi barcha kitoblarning dastlabki 10 betini ro‘yxatdan o‘tmasdan ham qorong‘u interfeysda qulay o‘qish mumkin. To‘liq hajmdagi kitoblar, yuklab olish va kengaytirilgan AI tahlil funksiyalari EduCore Plus / Pro obunalarida ochiladi.",
            audience: 'all',
            category: 'announcement',
            isPinned: false,
            ctaLabel: 'Tariflarni ko‘rish',
            ctaView: 'marketplace',
            likes: [],
            views: 159,
            createdBy: 'EduCore-AI',
            createdAt: seedBookNow,
          },
          {
            id: 'news_daily_ai_10',
            title: "Kunlik 10 ta bepul AI so‘rovi va shaxsiy o‘quv intizomi",
            body: "Bepul tarifda AI Ustoz va Kod AI bo‘yicha kuniga 10 ta so‘rov limiti joriy qilindi — qolgan kunlik limitni dashboard, AI Ustoz va Kod AI sahifalarida real vaqtda kuzatishingiz mumkin. Plus va Pro tariflarda kunlik limit sezilarli oshiriladi.",
            audience: 'students',
            category: 'tip',
            isPinned: false,
            ctaLabel: 'AI Ustozga o‘tish',
            ctaView: 'ai-tutor',
            likes: [],
            views: 132,
            createdBy: 'EduCore-AI',
            createdAt: seedBookNow,
          },
        ];
        if (!Array.isArray(parsed.announcements)) {
          parsed.announcements = [];
          dirty = true;
        }
        for (const item of [...seedNewsItems].reverse()) {
          if (!parsed.announcements.some((a) => a.id === item.id)) {
            parsed.announcements.unshift(item);
            dirty = true;
          }
        }
        // Backfill A-E olympiad problems & private Top-10 olympiad while preserving admin changes
        const seedTemplate = createSeedDatabase();
        if (!Array.isArray(parsed.competitions)) {
          parsed.competitions = [];
          dirty = true;
        }
        for (const sc of seedTemplate.competitions) {
          const existing = parsed.competitions.find((c) => c.id === sc.id);
          if (!existing) {
            parsed.competitions.push(sc);
            dirty = true;
          } else {
            if (!existing.visibility) {
              existing.visibility = sc.visibility || 'public';
              dirty = true;
            }
            if (!Array.isArray(existing.problems) || existing.problems.length === 0) {
              existing.problems = sc.problems || [];
              dirty = true;
            }
            if (!Array.isArray(existing.allowedUserIds)) {
              existing.allowedUserIds = [];
              dirty = true;
            }
          }
        }
        // Idempotent migration: codeAiHistory + free daily AI limit 30 -> 10
        if (!Array.isArray(parsed.codeAiHistory)) {
          parsed.codeAiHistory = [];
          dirty = true;
        }
        if (parsed.platformSettings && parsed.platformSettings.freeDailyAiLimit === 30) {
          parsed.platformSettings.freeDailyAiLimit = 10;
          dirty = true;
        }
        if (Array.isArray(parsed.platformSettings?.subscriptionPlans)) {
          const freePlan = parsed.platformSettings.subscriptionPlans.find((p) => p.id === 'plan_free' || p.code === 'free');
          if (freePlan && freePlan.dailyAiLimit === 30) {
            freePlan.dailyAiLimit = 10;
            freePlan.featuresUz = [
              "Kuniga 10 ta AI Ustoz va Kod AI so'rovi",
              'Kitoblardan dastlabki 10 betni bepul PDF o‘qish',
              'Asosiy testlar va reytinglar',
              'Ochiq olimpiadalarda ishtirok etish',
            ];
            freePlan.featuresEn = [
              '10 daily AI Tutor & Code AI prompts',
              'Free 10-page PDF preview for library books',
              'Core quizzes & leaderboards',
              'Public olympiad participation',
            ];
            freePlan.featuresRu = [
              '10 запросов в день к AI-учителю и Код AI',
              'Бесплатный просмотр первых 10 страниц PDF-книг',
              'Базовые тесты и рейтинги',
              'Участие в открытых олимпиадах',
            ];
            dirty = true;
          }
        }
        if (dirty) {
          persistSync(parsed);
        }
        cachedDb = parsed;
        return cachedDb;
      }
    } catch (err) {
      console.error('Failed to read database file, reinitializing:', err);
    }
  }
  cachedDb = createSeedDatabase();
  persistSync(cachedDb);
  return cachedDb;
}

function persistSync(db: DatabaseSchema): void {
  ensureDir();
  const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export async function saveDb(): Promise<void> {
  if (!cachedDb) return;
  const snapshot = cachedDb;
  writeQueue = writeQueue.then(() => {
    persistSync(snapshot);
  }).catch((err) => {
    console.error('Failed to persist database:', err);
  });
  return writeQueue;
}

export function getOrCreateProfile(userId: string): UserProfile {
  const db = getDb();
  let profile = db.profiles.find((p) => p.userId === userId);
  if (!profile) {
    profile = {
      userId,
      avatarUrl: '',
      grade: '9-sinf',
      school: '',
      bio: '',
      interests: ['Matematika', 'Dasturlash'],
      language: 'uz',
      xp: 0,
      level: 1,
      streakDays: 0,
      longestStreak: 0,
      lastActiveDate: '',
      dailyGoalMinutes: 45,
      completedMinutesToday: 0,
      showInLeaderboard: true,
      isPremium: false,
      premiumUntil: null,
      aiRequestsToday: 0,
      aiQuotaDate: todayDateKey(),
      favoriteSubjects: ['Matematika', "Sun'iy intellekt"],
    };
    db.profiles.push(profile);
  }
  // Reset daily AI quota when day rolls over
  const today = todayDateKey();
  if (profile.aiQuotaDate !== today) {
    profile.aiQuotaDate = today;
    profile.aiRequestsToday = 0;
    profile.completedMinutesToday = 0;
  }
  // Admins and Super Admins always hold the highest subscription tier (EduCore Pro)
  const ownerUser = db.users.find((u) => u.id === userId);
  if (ownerUser && (ownerUser.role === 'ADMIN' || ownerUser.role === 'SUPER_ADMIN')) {
    profile.isPremium = true;
    profile.premiumPlanCode = 'pro';
    profile.premiumUntil = null;
    const proPlan = db.platformSettings.subscriptionPlans.find((p) => p.code === 'pro');
    profile.premiumDailyAiLimit = Math.max(1000, proPlan?.dailyAiLimit || 0, db.platformSettings.premiumDailyAiLimit || 0);
  }
  return profile;
}

export function awardXP(
  userId: string,
  amount: number,
  reason: string,
  refType: string,
  refId: string,
  preventDuplicate = true
): { awarded: boolean; newXp: number; newLevel: number; unlockedAchievements: string[] } {
  const db = getDb();
  if (preventDuplicate) {
    const exists = db.xpTransactions.some(
      (tx) => tx.userId === userId && tx.refType === refType && tx.refId === refId
    );
    if (exists) {
      const p = getOrCreateProfile(userId);
      return { awarded: false, newXp: p.xp, newLevel: p.level, unlockedAchievements: [] };
    }
  }

  const profile = getOrCreateProfile(userId);
  const safeAmount = Math.max(0, Math.min(1000, Math.round(amount)));
  profile.xp += safeAmount;
  profile.level = levelFromXp(profile.xp);

  // Update streak
  const today = todayDateKey();
  if (profile.lastActiveDate !== today) {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    profile.streakDays = profile.lastActiveDate === yesterday ? profile.streakDays + 1 : 1;
    profile.longestStreak = Math.max(profile.longestStreak, profile.streakDays);
    profile.lastActiveDate = today;
  }

  const tx: XPTransaction = {
    id: createId('xp'),
    userId,
    amount: safeAmount,
    reason,
    refType,
    refId,
    createdAt: new Date().toISOString(),
  };
  db.xpTransactions.unshift(tx);

  // Check achievements server-side
  const unlockedAchievements: string[] = [];
  const lessonCount = db.enrollments
    .filter((e) => e.userId === userId)
    .reduce((acc, e) => acc + e.completedLessonIds.length, 0);
  const quizCount = db.quizAttempts.filter((a) => a.userId === userId).length;
  const aiCount = db.aiMessages.filter((m) => m.userId === userId && m.role === 'user').length;
  const compCount = db.competitionRegistrations.filter((r) => r.userId === userId).length;

  for (const ach of db.achievements) {
    const already = db.userAchievements.some(
      (ua) => ua.userId === userId && ua.achievementId === ach.id
    );
    if (already) continue;
    let met = false;
    if (ach.requirementType === 'xp' && profile.xp >= ach.requirementValue) met = true;
    if (ach.requirementType === 'streak' && profile.streakDays >= ach.requirementValue) met = true;
    if (ach.requirementType === 'lessons' && lessonCount >= ach.requirementValue) met = true;
    if (ach.requirementType === 'quizzes' && quizCount >= ach.requirementValue) met = true;
    if (ach.requirementType === 'ai_chats' && aiCount >= ach.requirementValue) met = true;
    if (ach.requirementType === 'competitions' && compCount >= ach.requirementValue) met = true;

    if (met) {
      db.userAchievements.push({
        id: createId('ua'),
        userId,
        achievementId: ach.id,
        unlockedAt: new Date().toISOString(),
      });
      profile.xp += ach.xpReward;
      profile.level = levelFromXp(profile.xp);
      unlockedAchievements.push(ach.titleUz);
      pushNotification(
        userId,
        `Yangi yutuq: ${ach.titleUz}`,
        `${ach.descriptionUz} (+${ach.xpReward} XP)`,
        'achievement',
        'profile'
      );
    }
  }

  return { awarded: true, newXp: profile.xp, newLevel: profile.level, unlockedAchievements };
}

export function pushNotification(
  userId: string,
  title: string,
  body: string,
  kind: Notification['kind'],
  linkView?: string
): void {
  const db = getDb();
  db.notifications.unshift({
    id: createId('ntf'),
    userId,
    title,
    body,
    kind,
    isRead: false,
    linkView,
    createdAt: new Date().toISOString(),
  });
}

export function recordAuditLog(
  actor: { id: string; fullName: string; role: DatabaseSchema['users'][number]['role'] },
  action: string,
  targetType: string,
  targetId: string,
  details: string
): void {
  const db = getDb();
  db.auditLogs.unshift({
    id: createId('aud'),
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action,
    targetType,
    targetId,
    details,
    createdAt: new Date().toISOString(),
  });
}
