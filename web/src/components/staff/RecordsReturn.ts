'use client'

import { createContext } from 'react'

export const RecordsReturn=createContext<{path:string;remember:(path:string)=>void}>({
  path:'/staff/records',remember:()=>{},
})
