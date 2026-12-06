import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import { connectDatabase } from './config/db';
import { Community, Post, User } from './models';

const STARTER_COMMUNITIES = [
  {
    name: 'DSA & Competitive Prep',
    description:
      'Daily problem breakdowns, graph & DP patterns, complexity reviews, and LeetCode accountability.',
    category: 'DSA',
    tags: ['dsa', 'leetcode', 'dp', 'graphs'],
    rules: [
      'Share your thought process or brute-force attempt when asking for help.',
      'Include time & space complexity in solution snippets.',
    ],
    accentColor: '#7C3AED',
  },
  {
    name: 'System Design Club',
    description:
      'Architecture deep dives: caching, sharding, queues, rate limiters, and real-time distributed systems.',
    category: 'System Design',
    tags: ['systemdesign', 'distributed', 'scaling', 'databases'],
    rules: [
      'Frame designs around functional + non-functional requirements.',
      'Discuss tradeoffs (latency vs consistency, cost vs throughput).',
    ],
    accentColor: '#0EA5E9',
  },
  {
    name: 'Backend & Infra Builders',
    description:
      'Node.js, Go, Postgres, Redis, Docker, and production API engineering discussions.',
    category: 'Backend',
    tags: ['backend', 'nodejs', 'redis', 'sql'],
    rules: [
      'Include reproducible snippets or schema details when debugging.',
      'Keep feedback constructive and actionable.',
    ],
    accentColor: '#10B981',
  },
  {
    name: 'Placement 2026 Hub',
    description:
      'Resume reviews, OA experiences, mock interview partner matching, and interview debriefs.',
    category: 'Placement Prep',
    tags: ['placements', 'mockinterview', 'career', 'resume'],
    rules: [
      'Anonymize confidential company details if restricted.',
      'Respect everyone prepping at different stages.',
    ],
    accentColor: '#00D4FF',
  },
];

async function runSeed() {
  await connectDatabase();

  let mentor = await User.findOne({ email: 'mentor@prepsync.dev' });
  if (!mentor) {
    mentor = await User.findOne().sort({ createdAt: 1 });
  }
  if (!mentor) {
    mentor = await User.create({
      email: 'mentor@prepsync.dev',
      name: 'PrepSync Mentor',
      emailVerified: true,
      onboardingComplete: true,
      goal: 'practice',
      targetDomains: ['dsa', 'systemDesign', 'backend'],
      streak: 14,
      bio: 'Curated interview prep challenges, code patterns, and system design notes.',
      readinessIndex: {
        overall: 92,
        dsa: 94,
        systemDesign: 91,
        backend: 93,
        conceptual: 90,
        behavioural: 88,
        lastUpdated: new Date(),
      },
    });
  }

  for (const item of STARTER_COMMUNITIES) {
    const exists = await Community.findOne({ name: item.name });
    if (!exists) {
      await Community.create({
        ...item,
        creator: mentor._id,
        members: [mentor._id],
      });
    }
  }

  const existingPosts = await Post.countDocuments({ community: { $exists: false } });
  if (existingPosts === 0) {
    await Post.create([
      {
        author: mentor._id,
        category: 'DSA',
        postType: 'code',
        content:
          'Classic Sliding Window template in TypeScript — works for Longest Substring Without Repeating Characters, Minimum Window Substring, and Subarray Product Less Than K. Click Run to test it! #DSA #SlidingWindow #TypeScript',
        codeSnippet: {
          language: 'typescript',
          title: 'Longest Unique Substring (O(n))',
          code: `function lengthOfLongestSubstring(s: string): number {
  const seen = new Map<string, number>();
  let left = 0;
  let best = 0;
  for (let right = 0; right < s.length; right++) {
    const ch = s[right];
    if (seen.has(ch) && seen.get(ch)! >= left) {
      left = seen.get(ch)! + 1;
    }
    seen.set(ch, right);
    best = Math.max(best, right - left + 1);
  }
  return best;
}

console.log(lengthOfLongestSubstring("abcabcbb")); // 3
console.log(lengthOfLongestSubstring("pwwkew"));   // 3`,
        },
      },
      {
        author: mentor._id,
        category: 'System Design',
        postType: 'poll',
        content:
          'Which system design deep dive should we host on Live Stream this weekend? Vote below! #SystemDesign #LiveCoding',
        poll: {
          options: [
            { text: 'Distributed Rate Limiter (Redis + Token Bucket)', votes: [] },
            { text: 'Real-Time Collaborative Editor (CRDT / Yjs)', votes: [] },
            { text: 'Chat & Presence Architecture at Scale', votes: [] },
          ],
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      },
    ]);
  }

  console.log('[Seed] Starter communities and posts ready.');
  await mongoose.disconnect();
}

runSeed().catch((err) => {
  console.error('[Seed] Failed:', err);
  process.exit(1);
});
