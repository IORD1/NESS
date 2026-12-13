import { MinusIcon, PlusIcon } from "@radix-ui/react-icons"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer"
import { Radius } from "lucide-react"

import ButtonMain from "./ButtonMain"
import ButtonLight from "./ButtonLight"
import { useToast } from "@/components/ui/use-toast"
import { postJson } from "@/lib/api"

const MIN_RADIUS = 400
const MAX_RADIUS = 8000
const STEP = 200

const metres = new Intl.NumberFormat("en-IN")

/**
 * The "Set Radius" button over the map and its drawer.
 *   radius: the radius currently in use, in metres
 *   onSave: called with the new radius once the backend has accepted it
 */
export function SetRadius({ radius: savedRadius = 1000, onSave }) {
  const [open, setOpen] = useState(false)
  // what the drawer is showing; only becomes the real radius on Save
  const [radius, setradius] = useState(savedRadius)
  const [saving, setSaving] = useState(false)
  const { toast } = useToast()

  function handleOpenChange(next) {
    if (next) setradius(savedRadius)
    setOpen(next)
  }

  function onClick(adjust) {
    setradius((current) => Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, current + adjust)))
  }

  async function postRadiusToBackend(radius) {
    try {
      const { ok, status } = await postJson('/receive_radius', { radius })
      if (ok) return "saved"
      return status === 401 || status === 422 ? "signed-out" : "failed"
    } catch (error) {
      console.error("Saving the radius failed:", error)
      return "failed"
    }
  }

  async function saveRadius(){
    if (saving) return
    setSaving(true)
    const outcome = await postRadiusToBackend(radius)
    setSaving(false)

    if (outcome !== "saved") {
      toast({
        variant: "destructive",
        title: "Radius not saved",
        description: outcome === "signed-out"
          ? "Log in again to change the radius."
          : "Couldn't reach the server. Try again in a moment.",
      })
      return
    }

    onSave?.(radius)
    setOpen(false)
    toast({
      title: "Radius saved",
      description: `Searching within ${metres.format(radius)} m of each pin.`,
    })
  }

  return (
    <Drawer open={open} onOpenChange={handleOpenChange}>
      <DrawerTrigger asChild>
        <Button variant="default" id="setRadiusButton">
          <Radius className="mr-2 h-4 w-4" aria-hidden="true" />
          Set Radius
          <span className="setRadiusValue">{metres.format(savedRadius)} m</span>
        </Button>
      </DrawerTrigger>
      <DrawerContent>
        <div className="mx-auto w-full max-w-sm">
          <DrawerHeader>
            <DrawerTitle>Set Radius</DrawerTitle>
            <DrawerDescription>
              How far around each pin to look for amenities. Use a bigger radius for remote areas.
            </DrawerDescription>
          </DrawerHeader>
          <div className="p-4 pb-0">
            <div className="flex items-center justify-center space-x-2">
              <Button
                variant="outline"
                size="icon"
                className="h-11 w-11 shrink-0 rounded-full border-2"
                onClick={() => onClick(-STEP)}
                disabled={radius <= MIN_RADIUS}
              >
                <MinusIcon className="h-5 w-5" />
                <span className="sr-only">Decrease</span>
              </Button>
              <div className="flex-1 text-center" aria-live="polite">
                <div key={radius} className="radiusValue text-7xl font-bold tracking-tighter">
                  {radius}
                </div>
                <div className="text-[0.70rem] uppercase text-muted-foreground">
                  Meters
                </div>
              </div>
              <Button
                variant="outline"
                size="icon"
                className="h-11 w-11 shrink-0 rounded-full border-2"
                onClick={() => onClick(STEP)}
                disabled={radius >= MAX_RADIUS}
              >
                <PlusIcon className="h-5 w-5" />
                <span className="sr-only">Increase</span>
              </Button>
            </div>

          </div>
          <DrawerFooter>
            <ButtonMain size="md" text={saving ? "Saving" : "Save"} loading={saving} onClick={()=>{saveRadius()}} />
            <ButtonLight size="md" text={"Cancel"} onClick={() => setOpen(false)} />
          </DrawerFooter>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
