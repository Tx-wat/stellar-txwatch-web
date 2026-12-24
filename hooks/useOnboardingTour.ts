'use client'

import { useEffect, useState } from 'react'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import { TOUR_STEPS } from '@/lib/onboardingTourSteps'

export type { TourStep } from '@/lib/onboardingTourSteps'

export function useOnboardingTour() {
  const [isCompleted, setIsCompleted] = useState(false)
  const [showTour, setShowTour] = useState(false)
  const [currentStep, setCurrentStep] = useState(0)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    // eslint-disable-next-line no-restricted-globals -- TODO(ADR-0001): route onboarding flag through storage helper
    const completed = localStorage.getItem(STORAGE_KEYS.ONBOARDING_COMPLETED)
    setIsCompleted(!!completed)
    setShowTour(!completed)
  }, [])

  const completeTour = () => {
    localStorage.setItem(STORAGE_KEYS.ONBOARDING_COMPLETED, 'true')
    setIsCompleted(true)
    setShowTour(false)
  }

  const skipTour = () => {
    completeTour()
  }

  /** Clears the completion flag and restarts the tour from its first step, via the same storage key as completeTour. */
  const resetTour = () => {
    if (showTour) return
    // eslint-disable-next-line no-restricted-globals -- TODO(ADR-0001): route onboarding flag through storage helper
    localStorage.removeItem(STORAGE_KEYS.ONBOARDING_COMPLETED)
    setCurrentStep(0)
    setIsCompleted(false)
    setShowTour(true)
  }

  const nextStep = () => {
    if (currentStep < TOUR_STEPS.length - 1) {
      setCurrentStep(currentStep + 1)
    } else {
      completeTour()
    }
  }

  const previousStep = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1)
    }
  }

  return {
    mounted,
    showTour,
    isCompleted,
    currentStep,
    steps: TOUR_STEPS,
    nextStep,
    previousStep,
    skipTour,
    completeTour,
    resetTour,
  }
}
