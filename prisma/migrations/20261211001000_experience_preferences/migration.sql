CREATE TABLE "ExperiencePreference" (
    "userId" UUID NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "collapsed" BOOLEAN NOT NULL DEFAULT false,
    "theme" VARCHAR(8) NOT NULL DEFAULT 'system',
    "period" VARCHAR(8) NOT NULL DEFAULT 'month',
    "density" VARCHAR(12) NOT NULL DEFAULT 'comfortable',
    "insightDisplay" VARCHAR(12) NOT NULL DEFAULT 'all',
    "healthTarget" INTEGER NOT NULL DEFAULT 3,
    "healthCommitment" DECIMAL(24,8),
    "healthCommitmentDate" DATE,
    "widgets" TEXT[] DEFAULT ARRAY['wealth','cash','history','categories','attention','recent']::TEXT[],
    "indicators" TEXT[] DEFAULT ARRAY['bank','portfolio','liabilities','income','expense','result']::TEXT[],
    CONSTRAINT "ExperiencePreference_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "ExperiencePreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "DismissedInsight" (
    "userId" UUID NOT NULL,
    "key" VARCHAR(100) NOT NULL,
    CONSTRAINT "DismissedInsight_pkey" PRIMARY KEY ("userId", "key"),
    CONSTRAINT "DismissedInsight_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
