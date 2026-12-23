import { Resource } from './cache'
import { studentInfo, LocalStudent } from './interface'
import { Traditionalized } from '../utils/tw_cn'
import { dateFormat, SupportedLanguage } from './dateFormat'
import { foldOutfitStudents } from './outfits'
import { registerOutfitAvatars, registerOutfitId } from './outfitRegistry'

const resourceInstance = new Resource()
await resourceInstance.loadConfig()
const getData = <T>(file: string): Promise<T> => resourceInstance.getData(file)
const proxy1 = (url: string) => resourceInstance.proxy(url)
const proxy = (url: string[]) => resourceInstance.proxy(url)
const schoolList = await getData("/api/Schools/schools.json") as string[]

/*
数据请求方法
*/
const getAvatarImg = (student: number) => {
    return proxy1(`/api/Avatars/Kivo/Released/${student}.webp`)
}

const getSchoolIcon = (school: string) => {
    // ========================= Flag Birthday Icon Start =========================
    if (school.includes("-Birthday")) return `/momotalk/birthday.svg`
    // ========================= Flag Birthday Icon End =========================
    if (!schoolList.includes(school))
        return proxy1(`/api/Schools/ETC.png`)
    return proxy1(`/api/Schools/${school}.png`)
}

const getMessage = async <T = any[]>(student: string, storyid: string) => {
    return getData<T>(`/api/Stories/${student}/${storyid}.json`)
}

const getStickers = async (student: number) => {
    return (await getData(`/api/Stories/${student}/Stickers.json`)) as any[]
}

/** 衣装違いの Id → 基本生徒の Id（getStudents の実行後に設定される） */
let outfitBaseIdOf: Record<number, number> = {}
const getOutfitBaseIdOf = () => outfitBaseIdOf

const getStudents = async (rawLng: string) => {
    const lng = (rawLng === 'ja' ? 'jp' : rawLng) as SupportedLanguage
    const tools = {
        initStudentObject: (localItem: LocalStudent): studentInfo => ({
            Id: localItem.Id,
            Avatars: proxy(localItem.Avatar),
            Name: tools.fixStudentField(localItem, 'Name'),
            Bio: tools.fixStudentField(localItem, 'Bio'),
            Nickname: [...localItem.Nickname], // cached source is shared across language reloads; never push into it
            Birthday: dateFormat(localItem.Birthday, lng) || '???',
            Age: localItem.Age || '',
            School: localItem.School || 'ETC',
            Club: localItem.Club || '',
            Star: localItem.Star || 0,
            Released: localItem.Released || false,
            RelatedStudent: [],
            cnt: 0
        }),

        fixStudentField: (localItem: LocalStudent, field: 'Name' | 'Bio') => {
            // filling empty name or bio
            if (lng == 'en' && !localItem[field]['en'])
                return localItem[field]['jp'] || ''
            if (lng == 'kr' && !localItem[field]['kr'])
                return localItem[field]['jp'] || ''
            if (lng == 'tw' && !localItem[field]['tw'])
                return localItem[field]['zh']
                    ? Traditionalized(localItem[field]['zh'])
                    : ''
            return localItem[field][lng] || localItem[field]['jp'] || ''
        },

        fillNickname: (student: studentInfo, localItem: LocalStudent) => {
            if (localItem.Related && prefixTable[localItem.Related.ItemType]) {
                const relatedId = localItem.Related.ItemId
                const relatedLocalItem = local.find((ele) => ele.Id === relatedId)
                const nicknames = relatedLocalItem?.Nickname || []
                const prefixes = prefixTable[localItem.Related.ItemType]
                for (const prefix of prefixes) {
                    student.Nickname.push(
                        localItem.Nickname[0] + localItem.Related.ItemType,
                        prefix + tools.fixStudentField(localItem, 'Name') + prefix,
                        ...nicknames.map((nickname) => prefix + nickname + prefix)
                    )
                }
            }
        },

        fillRelatedStudent: (student: studentInfo, localItem: LocalStudent) => {
            const relatedStudents = !localItem.Related
                ? local.filter((ele) => ele.Related?.ItemId === student.Id)
                : [
                      local.find((ele) => ele.Id === localItem.Related!.ItemId)!,
                      ...local.filter(
                          (ele) =>
                              ele.Related?.ItemId === localItem.Related!.ItemId &&
                              ele.Id !== localItem.Id
                      )
                  ]

            student.RelatedStudent = relatedStudents.map((ele) => ({
                Id: ele.Id,
                Name: tools.fixStudentField(ele, 'Name'),
                Avatar: proxy1(ele.Avatar[0])
            }))
        }
    }

    const [allLocal, prefixTable] = await Promise.all([
        getData<LocalStudent[]>('/api/Momotalk/students.json'),
        getData<Record<string, string[]>>('/api/Momotalk/prefixTable.json')
    ])

    // 衣装違いは別の生徒にせず、基本生徒のアイコン候補（プラスボタンで選択）として統合する
    const { students: local, outfits, baseIdOf, avatarOutfits } = foldOutfitStudents(allLocal)
    outfitBaseIdOf = baseIdOf

    return local.map((localItem) => {
        const newStudent = tools.initStudentObject(localItem)
        newStudent.hasOutfits = outfits.has(localItem.Id)
        const labels = avatarOutfits.get(localItem.Id)
        if (labels) {
            newStudent.AvatarOutfits = labels
            // 選んだアイコンの衣装をプロンプトへ反映できるよう、アイコンURL→衣装名を登録する
            newStudent.Avatars.forEach((avatar, i) => {
                registerOutfitAvatars(avatar, labels[i])
                const variant = labels[i] ? outfits.get(localItem.Id)?.find((v) => v.Related?.ItemType === labels[i]) : undefined
                registerOutfitId(avatar, variant?.Id)
            })
        }
        tools.fillNickname(newStudent, localItem)
        // 衣装違いの呼び名でも検索できるように、基本生徒の呼び名へ追加する
        for (const outfit of outfits.get(localItem.Id) || []) {
            tools.fillNickname(newStudent, outfit)
            newStudent.Nickname.push(tools.fixStudentField(outfit, 'Name'), ...outfit.Nickname)
        }
        tools.fillRelatedStudent(newStudent, localItem)
        return newStudent
    })
}

export { getStudents, getOutfitBaseIdOf, getMessage, getSchoolIcon, getAvatarImg, getStickers, proxy }
