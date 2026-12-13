"use client"

import * as React from "react"

import { Progress } from "@/components/ui/progress"

export function ProgressBox(props) {
  const total = props.totalToBeLoaded || 1
  const value = Math.min(100, Math.max(0, (props.numberLoaded / total) * 100))

  return <Progress value={value} className="h-3 w-full bg-border" />
}
